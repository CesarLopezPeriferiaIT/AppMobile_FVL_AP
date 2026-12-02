/**
 * Sync engine: sends the outbox in small batches and in arrival order, one
 * entry at a time. Network errors and a definitive 401 stop the cycle without
 * consuming attempts or losing anything; validation errors move the entry to
 * 'failed' with the reason; temporary errors retry with exponential backoff.
 * Callers must not run two cycles at once (the composition uses singleFlight).
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { OutboxEntry } from '../domain/outbox-entry';
import {
  hasExhaustedAttempts,
  RETRY_POLICY,
  retryDelayMs,
  type RetryPolicy,
} from '../domain/retry-policy';
import type { SendOutcome } from '../domain/sync-contract';
import type { ConflictResolver } from './conflict-resolver';
import type { EntitySyncHandler, OutboxRequest } from './entity-sync-handler';
import type { OutboxStore } from './outbox-store';
import type { OutboxTransport } from './outbox-transport';

// Lotes pequeños: poca memoria en gama baja y poco trabajo perdido si el sistema suspende la app.
export const OUTBOX_BATCH_SIZE = 10;
// Tope por ciclo para no acaparar la red ni la batería; el siguiente disparo continúa.
export const OUTBOX_MAX_BATCHES_PER_CYCLE = 50;

export type OutboxCycleStop =
  'empty' | 'offline' | 'reauth-required' | 'retry-later' | 'batch-limit';

export type OutboxCycleResult = {
  readonly sent: number;
  readonly failed: number;
  readonly discarded: number;
  readonly stoppedBy: OutboxCycleStop;
};

export type ProcessOutboxDeps = {
  readonly store: OutboxStore;
  readonly transport: OutboxTransport;
  readonly handlers: readonly EntitySyncHandler[];
  readonly resolver: ConflictResolver;
  readonly onUnauthorized: () => void;
  readonly now: () => number;
  readonly random: () => number;
  readonly policy?: RetryPolicy;
  readonly batchSize?: number;
  readonly maxBatches?: number;
};

type EntryResult = {
  readonly sent: number;
  readonly failed: number;
  readonly discarded: number;
  readonly stop: OutboxCycleStop | null;
};

const SENT: EntryResult = { sent: 1, failed: 0, discarded: 0, stop: null };
const FAILED: EntryResult = { sent: 0, failed: 1, discarded: 0, stop: null };
const DISCARDED: EntryResult = { sent: 0, failed: 0, discarded: 1, stop: null };
const stopWith = (stop: OutboxCycleStop): EntryResult => ({
  sent: 0,
  failed: 0,
  discarded: 0,
  stop,
});

const sendSafely = async (
  transport: OutboxTransport,
  request: OutboxRequest,
  idempotencyKey: string,
): Promise<SendOutcome> => {
  try {
    return await transport.send(request, idempotencyKey);
  } catch {
    // El transporte no debería lanzar; si lo hace, se trata como temporal para no perder la entrada.
    return { kind: 'transient', reason: 'unexpected-error' };
  }
};

const buildRequest = (handler: EntitySyncHandler, entry: OutboxEntry): OutboxRequest | null => {
  try {
    return handler.toRequest(entry);
  } catch {
    return null;
  }
};

export const processOutbox = (deps: ProcessOutboxDeps) => {
  const {
    store,
    transport,
    resolver,
    onUnauthorized,
    now,
    random,
    policy = RETRY_POLICY,
    batchSize = OUTBOX_BATCH_SIZE,
    maxBatches = OUTBOX_MAX_BATCHES_PER_CYCLE,
  } = deps;
  const handlers = new Map(deps.handlers.map((handler) => [handler.entity, handler]));

  const retryLater = async (entry: OutboxEntry, reason: string): Promise<EntryResult> => {
    const attempts = entry.attempts + 1;
    if (hasExhaustedAttempts(attempts, policy)) {
      await store.markFailed(entry.id, `max-attempts: ${reason}`);
      return { ...FAILED, stop: 'retry-later' };
    }
    await store.scheduleRetry(entry.id, {
      attempts,
      nextAttemptAt: now() + retryDelayMs(attempts, random(), policy),
      lastError: reason,
    });
    // El servidor está fallando: el resto fallaría igual y seguir rompería el orden.
    return stopWith('retry-later');
  };

  const resolveConflict = async (
    handler: EntitySyncHandler,
    entry: OutboxEntry,
    server: unknown,
  ): Promise<EntryResult> => {
    if ((await resolver.resolve({ entry, server })) === 'manual') {
      await store.markFailed(entry.id, 'conflict');
      return FAILED;
    }
    await handler.applyServerVersion?.(entry, server);
    await store.markSent(entry.id);
    return DISCARDED;
  };

  const processEntry = async (entry: OutboxEntry): Promise<EntryResult> => {
    const handler = handlers.get(entry.entity);
    if (!handler) {
      // Sin handler no se puede enviar, pero tampoco se borra: queda visible como fallida.
      await store.markFailed(entry.id, 'no-handler');
      return FAILED;
    }
    const request = buildRequest(handler, entry);
    if (!request) {
      await store.markFailed(entry.id, 'invalid-payload');
      return FAILED;
    }
    const outcome = await sendSafely(transport, request, entry.idempotencyKey);
    switch (outcome.kind) {
      case 'sent':
        await store.markSent(entry.id);
        return SENT;
      case 'network':
        return stopWith('offline');
      case 'unauthorized':
        onUnauthorized();
        return stopWith('reauth-required');
      case 'conflict':
        return resolveConflict(handler, entry, outcome.server);
      case 'rejected':
        await store.markFailed(entry.id, outcome.reason);
        return FAILED;
      case 'transient':
        return retryLater(entry, outcome.reason);
    }
  };

  const add = (totals: OutboxCycleResult, result: EntryResult): OutboxCycleResult => ({
    sent: totals.sent + result.sent,
    failed: totals.failed + result.failed,
    discarded: totals.discarded + result.discarded,
    stoppedBy: result.stop ?? totals.stoppedBy,
  });

  const processEntries = async (
    entries: readonly OutboxEntry[],
    totals: OutboxCycleResult,
  ): Promise<{ readonly totals: OutboxCycleResult; readonly stopped: boolean }> => {
    const [entry, ...rest] = entries;
    if (!entry) {
      return { totals, stopped: false };
    }
    const result = await processEntry(entry);
    const next = add(totals, result);
    return result.stop ? { totals: next, stopped: true } : processEntries(rest, next);
  };

  const processBatches = async (
    remaining: number,
    totals: OutboxCycleResult,
  ): Promise<OutboxCycleResult> => {
    if (remaining === 0) {
      return { ...totals, stoppedBy: 'batch-limit' };
    }
    const batch = await store.peekDue(now(), batchSize);
    if (batch.length === 0) {
      return { ...totals, stoppedBy: 'empty' };
    }
    await store.markSending(batch.map((entry) => entry.id));
    const { totals: next, stopped } = await processEntries(batch, totals);
    if (stopped) {
      return next;
    }
    // Un lote incompleto significa que no quedaba nada listo: se evita otra consulta.
    return batch.length < batchSize
      ? { ...next, stoppedBy: 'empty' }
      : processBatches(remaining - 1, next);
  };

  return async (): Promise<OutboxCycleResult> => {
    // Lo que quedó en 'sending' es de un ciclo interrumpido: se reenvía con la misma llave de idempotencia.
    await store.releaseSending();
    try {
      return await processBatches(maxBatches, {
        sent: 0,
        failed: 0,
        discarded: 0,
        stoppedBy: 'empty',
      });
    } finally {
      // Al detenerse a mitad de lote, el resto vuelve a 'pending' sin consumir intentos.
      await store.releaseSending();
    }
  };
};
