/**
 * Saves a local change in the outbox so it reaches the server on the next
 * sync. It never sends anything by itself.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createAppError } from '../../../core/errors/app-error';
import { isOutboxOperation, type OutboxEntry, type OutboxOperation } from '../domain/outbox-entry';
import type { OutboxStore } from './outbox-store';

export type EnqueueOutboxInput = {
  readonly entity: string;
  readonly operation: OutboxOperation;
  readonly payload: unknown;
};

export type EnqueueOutboxDeps = {
  readonly store: OutboxStore;
  // UUID v4; también da la llave de idempotencia, que no cambia entre reintentos.
  readonly newId: () => string;
  readonly now: () => number;
};

const isJsonSerializable = (payload: unknown): boolean => {
  try {
    return JSON.stringify(payload) !== undefined;
  } catch {
    // Referencias circulares o BigInt: no se pueden guardar ni enviar.
    return false;
  }
};

export const enqueueOutbox =
  ({ store, newId, now }: EnqueueOutboxDeps) =>
  async ({ entity, operation, payload }: EnqueueOutboxInput): Promise<OutboxEntry> => {
    if (entity.trim() === '' || !isOutboxOperation(operation) || !isJsonSerializable(payload)) {
      throw createAppError('invalid-input', 'The outbox entry is not valid');
    }
    const createdAt = now();
    const entry: OutboxEntry = {
      id: newId(),
      entity: entity.trim(),
      operation,
      payload,
      idempotencyKey: newId(),
      status: 'pending',
      attempts: 0,
      lastError: null,
      createdAt,
      nextAttemptAt: createdAt,
    };
    await store.enqueue(entry);
    return entry;
  };
