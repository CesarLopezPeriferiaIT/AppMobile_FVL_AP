/**
 * Outbox store over the SQL port. Every operation is a single statement, so it
 * is atomic without explicit transactions, and every read has a LIMIT.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createAppError } from '../../../core/errors/app-error';
import { asStorageError } from '../../../core/storage/secure-storage';
import type { OutboxCounts, OutboxStore } from '../application/outbox-store';
import { isOutboxEntryStatus, isOutboxOperation, type OutboxEntry } from '../domain/outbox-entry';
import type { SqlDatabase } from './sql-database';

type OutboxRow = {
  readonly id: string;
  readonly entity: string;
  readonly operation: string;
  readonly payload: string;
  readonly idempotency_key: string;
  readonly status: string;
  readonly attempts: number;
  readonly last_error: string | null;
  readonly created_at: number;
  readonly next_attempt_at: number;
};

const COLUMNS =
  'id, entity, operation, payload, idempotency_key, status, attempts, last_error, created_at, next_attempt_at';

const parsePayload = (raw: string): unknown => {
  try {
    return JSON.parse(raw);
  } catch {
    // El handler recibe null y lo rechaza: la entrada queda como fallida en lugar de bloquear la cola.
    return null;
  }
};

const toEntry = (row: OutboxRow): OutboxEntry => {
  const { operation, status } = row;
  // Las restricciones CHECK lo impiden; si llega a pasar, la base está dañada.
  if (!isOutboxOperation(operation) || !isOutboxEntryStatus(status)) {
    throw createAppError('storage', 'Corrupted outbox row');
  }
  return {
    id: row.id,
    entity: row.entity,
    operation,
    payload: parsePayload(row.payload),
    idempotencyKey: row.idempotency_key,
    status,
    attempts: row.attempts,
    lastError: row.last_error,
    createdAt: row.created_at,
    nextAttemptAt: row.next_attempt_at,
  };
};

// La cola se envía en orden: una entrada que todavía espera su reintento detiene a las siguientes.
const duePrefix = (rows: readonly OutboxRow[], now: number): readonly OutboxRow[] => {
  const firstWaiting = rows.findIndex((row) => row.next_attempt_at > now);
  return firstWaiting === -1 ? rows : rows.slice(0, firstWaiting);
};

export const createSqliteOutboxStore = (getDatabase: () => Promise<SqlDatabase>): OutboxStore => {
  const withDatabase = async <T>(operation: (database: SqlDatabase) => Promise<T>): Promise<T> => {
    try {
      return await operation(await getDatabase());
    } catch (error) {
      throw asStorageError(error);
    }
  };

  return {
    enqueue: (entry) =>
      withDatabase(async (database) => {
        await database.run(
          `INSERT INTO outbox (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            entry.id,
            entry.entity,
            entry.operation,
            JSON.stringify(entry.payload),
            entry.idempotencyKey,
            entry.status,
            entry.attempts,
            entry.lastError,
            entry.createdAt,
            entry.nextAttemptAt,
          ],
        );
      }),
    peekDue: (now, limit) =>
      withDatabase(async (database) => {
        const rows = await database.all<OutboxRow>(
          `SELECT ${COLUMNS} FROM outbox WHERE status = 'pending' ORDER BY seq LIMIT ?`,
          [limit],
        );
        return duePrefix(rows, now).map(toEntry);
      }),
    markSending: (ids) =>
      withDatabase(async (database) => {
        if (ids.length === 0) {
          return;
        }
        const placeholders = ids.map(() => '?').join(', ');
        await database.run(
          `UPDATE outbox SET status = 'sending' WHERE id IN (${placeholders})`,
          ids,
        );
      }),
    markSent: (id) =>
      withDatabase(async (database) => {
        await database.run('DELETE FROM outbox WHERE id = ?', [id]);
      }),
    markFailed: (id, reason) =>
      withDatabase(async (database) => {
        await database.run("UPDATE outbox SET status = 'failed', last_error = ? WHERE id = ?", [
          reason,
          id,
        ]);
      }),
    scheduleRetry: (id, { attempts, nextAttemptAt, lastError }) =>
      withDatabase(async (database) => {
        await database.run(
          "UPDATE outbox SET status = 'pending', attempts = ?, next_attempt_at = ?, last_error = ? WHERE id = ?",
          [attempts, nextAttemptAt, lastError, id],
        );
      }),
    releaseSending: () =>
      withDatabase(async (database) => {
        await database.run("UPDATE outbox SET status = 'pending' WHERE status = 'sending'");
      }),
    count: () =>
      withDatabase(async (database) => {
        const row = await database.first<{ readonly total: number }>(
          'SELECT COUNT(*) AS total FROM outbox',
        );
        return row?.total ?? 0;
      }),
    countByStatus: () =>
      withDatabase(async (database) => {
        const rows = await database.all<{ readonly status: string; readonly total: number }>(
          'SELECT status, COUNT(*) AS total FROM outbox GROUP BY status',
        );
        const totalOf = (status: string): number =>
          rows.find((row) => row.status === status)?.total ?? 0;
        const counts: OutboxCounts = {
          pending: totalOf('pending'),
          sending: totalOf('sending'),
          failed: totalOf('failed'),
        };
        return counts;
      }),
  };
};
