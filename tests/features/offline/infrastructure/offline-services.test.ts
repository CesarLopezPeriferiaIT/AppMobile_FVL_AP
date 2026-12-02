/**
 * Tests for the offline composition: enqueue publishes the status, a single
 * sync cycle at a time, erasing everything, and the lazy default instance.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { OutboxStatus } from '../../../../src/features/offline/domain/outbox-entry';
import { getOfflineServices } from '../../../../src/features/offline/infrastructure/offline-services';
import { createRecordingTransport, createTestOffline } from '../../../support/offline-fakes';
import { createSqliteDouble } from '../../../support/sqlite-double';

jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: jest.fn(),
  deleteDatabaseAsync: jest.fn(),
}));

describe('createOfflineServices', () => {
  it('publishes the counts after enqueueing and after a cycle', async () => {
    const { services } = createTestOffline();
    const seen: OutboxStatus[] = [];
    services.subscribeStatus((status) => seen.push(status));
    await services.enqueue({ entity: 'note', operation: 'create', payload: { a: 1 } });
    await services.enqueue({ entity: 'ghost', operation: 'delete', payload: { id: 1 } });
    expect(services.currentStatus()).toEqual({
      pending: 2,
      sending: 0,
      failed: 0,
      isSyncing: false,
    });
    expect(await services.countPending()).toBe(2);

    const { transport } = createRecordingTransport();
    const result = await services.sync({ transport, onUnauthorized: jest.fn() });
    expect(result).toMatchObject({ sent: 1, failed: 1, stoppedBy: 'empty' });
    expect(seen).toContainEqual({ pending: 2, sending: 0, failed: 0, isSyncing: true });
    expect(services.currentStatus()).toEqual({
      pending: 0,
      sending: 0,
      failed: 1,
      isSyncing: false,
    });
  });

  it('runs a single cycle at a time', async () => {
    const { services } = createTestOffline();
    await services.enqueue({ entity: 'note', operation: 'create', payload: {} });
    const { transport, calls } = createRecordingTransport();
    const context = { transport, onUnauthorized: jest.fn() };
    const [first, second] = await Promise.all([services.sync(context), services.sync(context)]);
    expect(first).toBe(second);
    expect(calls).toHaveLength(1);
    expect(await services.sync(context)).not.toBe(first);
  });

  it('passes the reaction to a definitive 401 to the engine', async () => {
    const { services } = createTestOffline();
    await services.enqueue({ entity: 'note', operation: 'create', payload: {} });
    const onUnauthorized = jest.fn();
    const { transport } = createRecordingTransport(() => ({ kind: 'unauthorized' }));
    expect((await services.sync({ transport, onUnauthorized })).stoppedBy).toBe('reauth-required');
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(await services.countPending()).toBe(1);
  });

  it('erases the database and its key and publishes an empty status', async () => {
    const { services, double, storage } = createTestOffline();
    await services.enqueue({ entity: 'note', operation: 'create', payload: {} });
    await services.clearAll();
    expect(services.currentStatus()).toEqual({
      pending: 0,
      sending: 0,
      failed: 0,
      isSyncing: false,
    });
    expect(await storage.getItem('fvl.offline.db-key')).toBeNull();
    expect(await double.exists('fvl-offline.db')).toBe(false);
    expect(await services.countPending()).toBe(0);
  });

  it('keeps the enqueued entry even if the status cannot be counted', async () => {
    const double = createSqliteDouble({ failOn: (sql) => sql.includes('GROUP BY status') });
    const { services } = createTestOffline({ double });
    await expect(
      services.enqueue({ entity: 'note', operation: 'create', payload: {} }),
    ).resolves.toMatchObject({ entity: 'note' });
    expect(await services.countPending()).toBe(1);
  });

  it('builds the default instance lazily and only once', () => {
    expect(getOfflineServices()).toBe(getOfflineServices());
    const sqlite: { openDatabaseAsync: jest.Mock } = jest.requireMock('expo-sqlite');
    expect(sqlite.openDatabaseAsync).not.toHaveBeenCalled();
  });
});
