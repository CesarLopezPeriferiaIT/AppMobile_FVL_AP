/**
 * Tests for the database encryption key kept in the secure store.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  createDatabaseKeyStore,
  DATABASE_KEY_STORAGE_KEY,
  isValidDatabaseKey,
} from '../../../../src/features/offline/infrastructure/database-key-store';
import { createFakeSecureStorage } from '../../../support/fakes';
import { sequentialBytes } from '../../../support/offline-fakes';

jest.mock('expo-crypto', () => ({
  getRandomBytesAsync: jest.fn(async (count: number) => new Uint8Array(count).fill(171)),
}));

describe('createDatabaseKeyStore', () => {
  it('creates a 32-byte random key in hex once and then reuses it', async () => {
    const storage = createFakeSecureStorage();
    const randomBytes = jest.fn(sequentialBytes());
    const keys = createDatabaseKeyStore(storage, randomBytes);
    const first = await keys.loadOrCreate();
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(randomBytes).toHaveBeenCalledWith(32);
    expect(storage.values.get(DATABASE_KEY_STORAGE_KEY)).toBe(first);
    expect(await keys.loadOrCreate()).toBe(first);
    expect(randomBytes).toHaveBeenCalledTimes(1);
  });

  it('replaces a damaged stored key', async () => {
    const storage = createFakeSecureStorage({ [DATABASE_KEY_STORAGE_KEY]: 'not-a-key' });
    const key = await createDatabaseKeyStore(storage, sequentialBytes()).loadOrCreate();
    expect(isValidDatabaseKey(key)).toBe(true);
  });

  it('uses expo-crypto by default', async () => {
    const key = await createDatabaseKeyStore(createFakeSecureStorage()).loadOrCreate();
    expect(key).toBe('ab'.repeat(32));
  });

  it('clears the key', async () => {
    const storage = createFakeSecureStorage();
    const keys = createDatabaseKeyStore(storage, sequentialBytes());
    await keys.loadOrCreate();
    await keys.clear();
    expect(storage.values.size).toBe(0);
  });
});
