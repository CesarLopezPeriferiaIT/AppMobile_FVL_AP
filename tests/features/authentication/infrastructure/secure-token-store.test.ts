/**
 * Tests for the token store over the secure storage port, including the
 * all-or-nothing save and the 'storage' error.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { SecureStorage } from '../../../../src/core/storage/secure-storage';
import { createSecureTokenStore } from '../../../../src/features/authentication/infrastructure/secure-token-store';
import { createFakeSecureStorage, failing, tokens } from '../../../support/fakes';

const KEYS = {
  access: 'fvl.auth.access-token',
  refresh: 'fvl.auth.refresh-token',
  expiresAt: 'fvl.auth.expires-at',
};

const failingOn = (failKey: string, initial: Readonly<Record<string, string>> = {}) => {
  const storage = createFakeSecureStorage(initial);
  const calls: string[] = [];
  const wrapped: SecureStorage = {
    getItem: storage.getItem,
    setItem: async (key, value) => {
      calls.push(`set ${key}`);
      if (key === failKey) {
        throw new Error('keychain write failed');
      }
      await storage.setItem(key, value);
    },
    deleteItem: async (key) => {
      calls.push(`delete ${key}`);
      await storage.deleteItem(key);
    },
  };
  return { storage, wrapped, calls };
};

describe('createSecureTokenStore', () => {
  it('saves each value under its own key and loads them back', async () => {
    const storage = createFakeSecureStorage();
    const store = createSecureTokenStore(storage);
    await store.save(tokens({ expiresAt: 123 }));
    expect(Object.fromEntries(storage.values)).toEqual({
      [KEYS.access]: 'access',
      [KEYS.refresh]: 'refresh',
      [KEYS.expiresAt]: '123',
    });
    expect(await store.load()).toEqual(tokens({ expiresAt: 123 }));
  });

  it('removes the expiry first and writes it last', async () => {
    const { wrapped, calls } = failingOn('none');
    await createSecureTokenStore(wrapped).save(tokens());
    expect(calls[0]).toBe(`delete ${KEYS.expiresAt}`);
    expect(calls[calls.length - 1]).toBe(`set ${KEYS.expiresAt}`);
  });

  it.each([KEYS.access, KEYS.refresh, KEYS.expiresAt])(
    'clears everything and throws storage when writing %s fails',
    async (failKey) => {
      const { storage, wrapped } = failingOn(failKey, {
        [KEYS.access]: 'old-access',
        [KEYS.refresh]: 'old-refresh',
        [KEYS.expiresAt]: '999',
      });
      const store = createSecureTokenStore(wrapped);
      await expect(store.save(tokens())).rejects.toMatchObject({ code: 'storage' });
      expect(storage.values.size).toBe(0);
      expect(await store.load()).toBeNull();
    },
  );

  it('still reports storage when the cleanup after a failed save also fails', async () => {
    const storage: SecureStorage = {
      getItem: async () => null,
      setItem: failing,
      deleteItem: failing,
    };
    await expect(createSecureTokenStore(storage).save(tokens())).rejects.toMatchObject({
      code: 'storage',
    });
  });

  it('reads a half-written new session as no session', async () => {
    const storage = createFakeSecureStorage({ [KEYS.access]: 'new-access' });
    expect(await createSecureTokenStore(storage).load()).toBeNull();
  });

  it('deletes a previous refresh token when the new set has none', async () => {
    const storage = createFakeSecureStorage({ [KEYS.refresh]: 'old' });
    await createSecureTokenStore(storage).save(tokens({ refreshToken: null }));
    expect(storage.values.has(KEYS.refresh)).toBe(false);
  });

  it('loads a session without refresh token', async () => {
    const storage = createFakeSecureStorage({ [KEYS.access]: 'a', [KEYS.expiresAt]: '10' });
    expect(await createSecureTokenStore(storage).load()).toEqual({
      accessToken: 'a',
      refreshToken: null,
      expiresAt: 10,
    });
  });

  it.each([
    ['nothing stored', {}],
    ['no access token', { [KEYS.expiresAt]: '10' }],
    ['no expiry', { [KEYS.access]: 'a' }],
    ['a corrupt expiry', { [KEYS.access]: 'a', [KEYS.expiresAt]: 'mañana' }],
  ])('returns null with %s', async (_label, initial) => {
    expect(await createSecureTokenStore(createFakeSecureStorage(initial)).load()).toBeNull();
  });

  it('clears every key', async () => {
    const storage = createFakeSecureStorage();
    const store = createSecureTokenStore(storage);
    await store.save(tokens());
    await store.clear();
    expect(storage.values.size).toBe(0);
  });

  it.each(['load', 'clear'] as const)('reports storage when %s fails', async (operation) => {
    const store = createSecureTokenStore({
      getItem: failing,
      setItem: failing,
      deleteItem: failing,
    });
    await expect(store[operation]()).rejects.toMatchObject({ code: 'storage' });
  });
});
