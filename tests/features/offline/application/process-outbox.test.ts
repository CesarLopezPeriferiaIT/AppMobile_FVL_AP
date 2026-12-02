/**
 * Tests for the sync engine against the real outbox store over the SQLite
 * double: order, batches, idempotency, retries with backoff and the 401, 4xx,
 * conflict and network cases.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { ConflictResolver } from '../../../../src/features/offline/application/conflict-resolver';
import { serverWinsResolver } from '../../../../src/features/offline/application/conflict-resolver';
import { enqueueOutbox } from '../../../../src/features/offline/application/enqueue-outbox';
import type { EntitySyncHandler } from '../../../../src/features/offline/application/entity-sync-handler';
import type { OutboxTransport } from '../../../../src/features/offline/application/outbox-transport';
import { processOutbox } from '../../../../src/features/offline/application/process-outbox';
import type { SendOutcome } from '../../../../src/features/offline/domain/sync-contract';
import { createDatabaseKeyStore } from '../../../../src/features/offline/infrastructure/database-key-store';
import {
  createLocalDatabase,
  LOCAL_DATABASE_NAME,
} from '../../../../src/features/offline/infrastructure/local-database';
import { OFFLINE_MIGRATIONS } from '../../../../src/features/offline/infrastructure/offline-migrations';
import { createSqliteOutboxStore } from '../../../../src/features/offline/infrastructure/sqlite-outbox-store';
import { createFakeSecureStorage } from '../../../support/fakes';
import {
  createRecordingTransport,
  noteHandler,
  sequentialBytes,
  sequentialIds,
  type RecordedSend,
} from '../../../support/offline-fakes';
import { createSqliteDouble } from '../../../support/sqlite-double';

type Row = {
  readonly id: string;
  readonly status: string;
  readonly attempts: number;
  readonly last_error: string | null;
  readonly next_attempt_at: number;
};

const throwingTransport: OutboxTransport = {
  send: async () => {
    throw new Error('socket exploded');
  },
};

const POLICY = { baseDelayMs: 1_000, maxDelayMs: 8_000, maxAttempts: 3 };

const setup = (
  options: {
    readonly respond?: (call: RecordedSend, index: number) => SendOutcome;
    readonly handlers?: readonly EntitySyncHandler[];
    readonly resolver?: ConflictResolver;
    readonly failTransport?: boolean;
  } = {},
) => {
  const clock = { now: 10_000 };
  const now = (): number => clock.now;
  const double = createSqliteDouble();
  const database = createLocalDatabase({
    driver: double,
    keyStore: createDatabaseKeyStore(createFakeSecureStorage(), sequentialBytes()),
    migrations: OFFLINE_MIGRATIONS,
    now,
  });
  const store = createSqliteOutboxStore(database.get);
  const enqueue = enqueueOutbox({ store, newId: sequentialIds(), now });
  const recording = createRecordingTransport(options.respond);
  const transport = options.failTransport ? throwingTransport : recording.transport;
  const onUnauthorized = jest.fn();
  const run = processOutbox({
    store,
    transport,
    handlers: options.handlers ?? [noteHandler],
    resolver: options.resolver ?? serverWinsResolver,
    onUnauthorized,
    now,
    random: () => 0,
    policy: POLICY,
    batchSize: 2,
    maxBatches: 3,
  });
  const add = async (count: number, entity = 'note') => {
    const entries = [];
    for (let index = 0; index < count; index += 1) {
      entries.push(await enqueue({ entity, operation: 'create', payload: { n: index } }));
    }
    return entries;
  };
  const rows = (): Row[] =>
    (double
      .engineOf(LOCAL_DATABASE_NAME)
      ?.prepare('SELECT id, status, attempts, last_error, next_attempt_at FROM outbox ORDER BY seq')
      .all() ?? []) as Row[];
  return { run, add, rows, store, clock, calls: recording.calls, onUnauthorized };
};

const sentPayloads = (calls: readonly RecordedSend[]): unknown[] =>
  calls.map((call) => call.request.body);

describe('processOutbox: happy path', () => {
  it('sends everything in arrival order, in batches, and empties the queue', async () => {
    const s = setup();
    const entries = await s.add(5);
    expect(await s.run()).toEqual({ sent: 5, failed: 0, discarded: 0, stoppedBy: 'empty' });
    expect(sentPayloads(s.calls)).toEqual([0, 1, 2, 3, 4].map((n) => ({ n })));
    expect(s.calls.map((call) => call.idempotencyKey)).toEqual(
      entries.map((entry) => entry.idempotencyKey),
    );
    expect(s.calls[0]?.request).toMatchObject({ method: 'POST', path: '/notes' });
    expect(s.rows()).toEqual([]);
  });

  it('stops at the batch limit and leaves the rest for the next trigger', async () => {
    const s = setup();
    await s.add(7);
    expect(await s.run()).toMatchObject({ sent: 6, stoppedBy: 'batch-limit' });
    expect(s.rows()).toHaveLength(1);
    expect(await s.run()).toMatchObject({ sent: 1, stoppedBy: 'empty' });
  });

  it('does nothing with an empty queue', async () => {
    const s = setup();
    expect(await s.run()).toEqual({ sent: 0, failed: 0, discarded: 0, stoppedBy: 'empty' });
    expect(s.calls).toEqual([]);
  });
});

describe('processOutbox: errors that must not lose anything', () => {
  it('stops on a network error without consuming attempts', async () => {
    const s = setup({ respond: () => ({ kind: 'network' }) });
    await s.add(3);
    expect(await s.run()).toMatchObject({ sent: 0, stoppedBy: 'offline' });
    expect(s.calls).toHaveLength(1);
    expect(s.rows().map(({ status, attempts }) => ({ status, attempts }))).toEqual([
      { status: 'pending', attempts: 0 },
      { status: 'pending', attempts: 0 },
      { status: 'pending', attempts: 0 },
    ]);
  });

  it('on a definitive 401 asks for reauthentication, stops and keeps everything pending', async () => {
    const s = setup({
      respond: (_call, index) =>
        index === 0 ? { kind: 'sent', body: {} } : { kind: 'unauthorized' },
    });
    await s.add(3);
    expect(await s.run()).toMatchObject({ sent: 1, stoppedBy: 'reauth-required' });
    expect(s.onUnauthorized).toHaveBeenCalledTimes(1);
    expect(s.rows().map((row) => [row.status, row.attempts])).toEqual([
      ['pending', 0],
      ['pending', 0],
    ]);
  });

  it('moves a validation error (4xx) to failed with the reason and keeps going', async () => {
    const s = setup({
      respond: (_call, index) =>
        index === 0
          ? { kind: 'rejected', reason: 'HTTP 422: documento inválido' }
          : { kind: 'sent', body: {} },
    });
    await s.add(3);
    expect(await s.run()).toMatchObject({ sent: 2, failed: 1, stoppedBy: 'empty' });
    expect(s.rows()).toEqual([
      expect.objectContaining({ status: 'failed', last_error: 'HTTP 422: documento inválido' }),
    ]);
    expect(await s.store.count()).toBe(1);
    // Una entrada fallida no vuelve a enviarse ni bloquea la cola.
    await s.add(1);
    expect(await s.run()).toMatchObject({ sent: 1 });
    expect(s.calls).toHaveLength(4);
  });

  it('keeps entries of an entity without handler as failed (no-handler)', async () => {
    const s = setup();
    await s.add(1, 'unknown-entity');
    await s.add(1);
    expect(await s.run()).toMatchObject({ sent: 1, failed: 1 });
    expect(s.rows()).toEqual([
      expect.objectContaining({ status: 'failed', last_error: 'no-handler' }),
    ]);
  });

  it('marks invalid-payload when the handler cannot build the request', async () => {
    const s = setup({
      handlers: [
        {
          entity: 'note',
          toRequest: () => {
            throw new Error('payload sin id');
          },
        },
      ],
    });
    await s.add(1);
    expect(await s.run()).toMatchObject({ failed: 1 });
    expect(s.rows()[0]).toMatchObject({ status: 'failed', last_error: 'invalid-payload' });
  });
});

describe('processOutbox: retries', () => {
  it('backs off exponentially, keeps the order and reuses the idempotency key', async () => {
    let serverDown = true;
    const s = setup({
      respond: () =>
        serverDown ? { kind: 'transient', reason: 'HTTP 503' } : { kind: 'sent', body: {} },
    });
    const [first] = await s.add(2);
    expect(await s.run()).toMatchObject({ sent: 0, stoppedBy: 'retry-later' });
    expect(s.rows()[0]).toMatchObject({
      attempts: 1,
      last_error: 'HTTP 503',
      next_attempt_at: 10_500,
    });

    // Antes de la espera no se envía nada, ni siquiera la segunda (no se adelanta).
    expect(await s.run()).toMatchObject({ sent: 0, stoppedBy: 'empty' });
    expect(s.calls).toHaveLength(1);

    s.clock.now = 10_500;
    expect(await s.run()).toMatchObject({ stoppedBy: 'retry-later' });
    expect(s.rows()[0]).toMatchObject({ attempts: 2, next_attempt_at: 11_500 });

    serverDown = false;
    s.clock.now = 11_500;
    expect(await s.run()).toMatchObject({ sent: 2, stoppedBy: 'empty' });
    expect(s.calls.map((call) => call.request.body)).toEqual([
      { n: 0 },
      { n: 0 },
      { n: 0 },
      { n: 1 },
    ]);
    expect(new Set(s.calls.slice(0, 3).map((call) => call.idempotencyKey))).toEqual(
      new Set([first?.idempotencyKey]),
    );
  });

  it('moves the entry to failed after the last attempt', async () => {
    const s = setup({ respond: () => ({ kind: 'transient', reason: 'HTTP 500' }) });
    await s.add(1);
    for (const at of [10_000, 20_000, 30_000]) {
      s.clock.now = at;
      await s.run();
    }
    expect(s.rows()[0]).toMatchObject({
      status: 'failed',
      attempts: 2,
      last_error: 'max-attempts: HTTP 500',
    });
    expect(s.calls).toHaveLength(3);
  });

  it('treats a transport that throws as a temporary error', async () => {
    const s = setup({ failTransport: true });
    await s.add(1);
    expect(await s.run()).toMatchObject({ stoppedBy: 'retry-later' });
    expect(s.rows()[0]).toMatchObject({
      status: 'pending',
      attempts: 1,
      last_error: 'unexpected-error',
    });
  });

  it('resends what an interrupted cycle left in sending, with the same key', async () => {
    const s = setup();
    const [entry] = await s.add(1);
    await s.store.markSending([entry?.id ?? '']);
    expect(await s.run()).toMatchObject({ sent: 1 });
    expect(s.calls[0]?.idempotencyKey).toBe(entry?.idempotencyKey);
  });
});

describe('processOutbox: conflicts', () => {
  it('lets the server win by default: applies its version and drops the local change', async () => {
    const applyServerVersion = jest.fn(async () => undefined);
    const s = setup({
      respond: () => ({ kind: 'conflict', server: { n: 'server' } }),
      handlers: [{ ...noteHandler, applyServerVersion }],
    });
    const [entry] = await s.add(1);
    expect(await s.run()).toMatchObject({ discarded: 1, stoppedBy: 'empty' });
    expect(applyServerVersion).toHaveBeenCalledWith(entry, { n: 'server' });
    expect(s.rows()).toEqual([]);
  });

  it('works without applyServerVersion', async () => {
    const s = setup({ respond: () => ({ kind: 'conflict', server: null }) });
    await s.add(1);
    expect(await s.run()).toMatchObject({ discarded: 1 });
  });

  it('keeps the entry as failed (conflict) with a manual resolver', async () => {
    const s = setup({
      respond: () => ({ kind: 'conflict', server: {} }),
      resolver: { resolve: async () => 'manual' },
    });
    await s.add(1);
    expect(await s.run()).toMatchObject({ failed: 1 });
    expect(s.rows()[0]).toMatchObject({ status: 'failed', last_error: 'conflict' });
  });
});
