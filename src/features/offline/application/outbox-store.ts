/**
 * Contract of the persistent outbox. Reads are always bounded (`limit`) so a
 * long queue never ends up whole in memory on low-end devices.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { OutboxEntry, OutboxStatus } from '../domain/outbox-entry';

export type OutboxCounts = Omit<OutboxStatus, 'isSyncing'>;

export type OutboxRetry = {
  readonly attempts: number;
  readonly nextAttemptAt: number;
  readonly lastError: string;
};

export type OutboxStore = {
  readonly enqueue: (entry: OutboxEntry) => Promise<void>;
  // Prefijo de la cola (en orden de llegada) listo para enviar: se detiene en la primera entrada que aún espera.
  readonly peekDue: (now: number, limit: number) => Promise<readonly OutboxEntry[]>;
  readonly markSending: (ids: readonly string[]) => Promise<void>;
  // Enviada con éxito: sale de la cola.
  readonly markSent: (id: string) => Promise<void>;
  readonly markFailed: (id: string, reason: string) => Promise<void>;
  readonly scheduleRetry: (id: string, retry: OutboxRetry) => Promise<void>;
  // Devuelve a 'pending' lo que quedó en 'sending' (ciclo interrumpido) sin consumir intentos.
  readonly releaseSending: () => Promise<void>;
  // Todo lo que aún no llegó al servidor, incluidas las fallidas.
  readonly count: () => Promise<number>;
  readonly countByStatus: () => Promise<OutboxCounts>;
};
