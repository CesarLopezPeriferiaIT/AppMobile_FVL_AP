/**
 * Tests for the outbox store over the SQLite double: bounded reads, due prefix
 * in arrival order, status changes and counts.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { OutboxEntry } from '../../../../src/features/offline/domain/outbox-entry';
import { runMigrations } from '../../../../src/features/offline/infrastructure/migrations';
import { OFFLINE_MIGRATIONS } from '../../../../src/features/offline/infrastructure/offline-migrations';
import type { SqlDatabase } from '../../../../src/features/offline/infrastructure/sql-database';
import { createSqliteOutboxStore } from '../../../../src/features/offline/infrastructure/sqlite-outbox-store';
import { createSqliteDouble } from '../../../support/sqlite-double';

const entry = (n: number, overrides: Partial<OutboxEntry> = {}): OutboxEntry => ({
  id: `id-${n}`,
  entity: 'note',
  operation: 'create',
  payload: { n, text: "con 'comillas'" },
  idempotencyKey: `key-${n}`,
  status: 'pending',
  attempts: 0,
  lastError: null,
  // El reloj puede ir hacia atrás: el orden no debe depender de createdAt.
  createdAt: 1_000 - n,
  nextAttemptAt: 0,
  ...overrides,
});

const setup = async () => {
  const double = createSqliteDouble();
  const database = await double.open('outbox.db');
  await runMigrations(database, OFFLINE_MIGRATIONS, () => 1);
  return { database, store: createSqliteOutboxStore(async () => database) };
};

describe('createSqliteOutboxStore', () => {
  it('round-trips an entry and returns due entries in arrival order with a limit', async () => {
    const { store } = await setup();
    for (const n of [1, 2, 3]) {
      await store.enqueue(entry(n));
    }
    const due = await store.peekDue(10, 2);
    expect(due).toEqual([entry(1), entry(2)]);
  });

  it('stops at the first entry still waiting for its retry', async () => {
    const { store } = await setup();
    await store.enqueue(entry(1));
    await store.enqueue(entry(2, { nextAttemptAt: 500 }));
    await store.enqueue(entry(3));
    expect((await store.peekDue(100, 10)).map((item) => item.id)).toEqual(['id-1']);
    expect((await store.peekDue(500, 10)).map((item) => item.id)).toEqual(['id-1', 'id-2', 'id-3']);
  });

  it('moves entries through sending, retry, failed and sent, and counts them', async () => {
    const { store } = await setup();
    for (const n of [1, 2, 3, 4]) {
      await store.enqueue(entry(n));
    }
    await store.markSending([]);
    await store.markSending(['id-1', 'id-2']);
    await store.markFailed('id-3', 'HTTP 422');
    expect(await store.countByStatus()).toEqual({ pending: 1, sending: 2, failed: 1 });
    expect((await store.peekDue(10, 10)).map((item) => item.id)).toEqual(['id-4']);

    await store.markSent('id-1');
    await store.releaseSending();
    await store.scheduleRetry('id-2', { attempts: 2, nextAttemptAt: 50, lastError: 'HTTP 503' });
    expect(await store.count()).toBe(3);
    expect(await store.peekDue(10, 10)).toEqual([]);
    expect(await store.peekDue(50, 10)).toEqual([
      entry(2, { attempts: 2, nextAttemptAt: 50, lastError: 'HTTP 503' }),
      entry(4),
    ]);
  });

  it('counts zero on an empty outbox', async () => {
    const { store } = await setup();
    expect(await store.count()).toBe(0);
    expect(await store.countByStatus()).toEqual({ pending: 0, sending: 0, failed: 0 });
  });

  it('rejects a duplicated idempotency key', async () => {
    const { store } = await setup();
    await store.enqueue(entry(1));
    await expect(store.enqueue(entry(2, { idempotencyKey: 'key-1' }))).rejects.toMatchObject({
      code: 'storage',
    });
  });

  it('hands an unreadable payload to the handler as null', async () => {
    const { database, store } = await setup();
    await store.enqueue(entry(1));
    await database.run("UPDATE outbox SET payload = '{roto'");
    expect((await store.peekDue(10, 1))[0]?.payload).toBeNull();
  });

  it('reports a corrupted row as a storage error', async () => {
    const corrupted: SqlDatabase = {
      exec: async () => undefined,
      run: async () => ({ changes: 0 }),
      first: async () => null,
      transaction: async (task) => task(),
      close: async () => undefined,
      all: async <T>(): Promise<T[]> =>
        [{ id: '1', operation: 'upsert', status: 'pending', next_attempt_at: 0 }] as T[],
    };
    const store = createSqliteOutboxStore(async () => corrupted);
    await expect(store.peekDue(10, 1)).rejects.toMatchObject({ code: 'storage' });
  });

  it('reports storage when the database cannot be opened', async () => {
    const store = createSqliteOutboxStore(async () => {
      throw new Error('no database');
    });
    await expect(store.count()).rejects.toMatchObject({ code: 'storage' });
  });
});
