/**
 * Test helpers for the offline feature: offline services over the SQLite
 * double, a recording transport and a sample entity handler.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { SecureStorage } from '../../src/core/storage/secure-storage';
import type {
  EntitySyncHandler,
  OutboxRequest,
} from '../../src/features/offline/application/entity-sync-handler';
import type { OutboxTransport } from '../../src/features/offline/application/outbox-transport';
import type { SendOutcome } from '../../src/features/offline/domain/sync-contract';
import { createDatabaseKeyStore } from '../../src/features/offline/infrastructure/database-key-store';
import {
  createOfflineServices,
  type OfflineServices,
} from '../../src/features/offline/infrastructure/offline-services';
import { createFakeSecureStorage } from './fakes';
import { createSqliteDouble, type SqliteDouble } from './sqlite-double';

// Bytes deterministas pero distintos en cada llamada, para distinguir llaves.
export const sequentialBytes = (start = 0): ((count: number) => Promise<Uint8Array>) => {
  let seed = start;
  return async (count) => {
    seed += 1;
    return Uint8Array.from({ length: count }, (_, index) => (seed * 31 + index) % 256);
  };
};

export const sequentialIds = (): (() => string) => {
  let next = 0;
  return () => {
    next += 1;
    return `uuid-${next}`;
  };
};

export type TestOffline = {
  readonly services: OfflineServices;
  readonly double: SqliteDouble;
  readonly storage: SecureStorage;
};

export const createTestOffline = (
  options: {
    readonly double?: SqliteDouble;
    readonly storage?: SecureStorage;
    readonly handlers?: readonly EntitySyncHandler[];
    readonly now?: () => number;
  } = {},
): TestOffline => {
  const double = options.double ?? createSqliteDouble();
  const storage = options.storage ?? createFakeSecureStorage();
  const services = createOfflineServices({
    driver: double,
    keyStore: createDatabaseKeyStore(storage, sequentialBytes()),
    handlers: options.handlers ?? [noteHandler],
    now: options.now ?? (() => 1_000),
    random: () => 0.5,
    newId: sequentialIds(),
  });
  return { services, double, storage };
};

export const noteHandler: EntitySyncHandler = {
  entity: 'note',
  toRequest: (entry) => ({
    method: entry.operation === 'create' ? 'POST' : entry.operation === 'update' ? 'PUT' : 'DELETE',
    path: '/notes',
    body: entry.payload,
  }),
};

export type RecordedSend = {
  readonly request: OutboxRequest;
  readonly idempotencyKey: string;
};

export const createRecordingTransport = (
  respond: (call: RecordedSend, index: number) => SendOutcome = () => ({ kind: 'sent', body: {} }),
): { readonly transport: OutboxTransport; readonly calls: RecordedSend[] } => {
  const calls: RecordedSend[] = [];
  return {
    calls,
    transport: {
      send: async (request, idempotencyKey) => {
        const call = { request, idempotencyKey };
        calls.push(call);
        return respond(call, calls.length - 1);
      },
    },
  };
};
