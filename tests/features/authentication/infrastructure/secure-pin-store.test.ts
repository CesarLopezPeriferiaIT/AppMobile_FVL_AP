/**
 * Tests for the PIN store over the secure storage port.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createSecurePinStore } from '../../../../src/features/authentication/infrastructure/secure-pin-store';
import { createFakeSecureStorage, failing, verifierFor } from '../../../support/fakes';

const VERIFIER_KEY = 'fvl.pin.verifier';
const ATTEMPTS_KEY = 'fvl.pin.failed-attempts';

describe('createSecurePinStore', () => {
  it('stores the verifier and the counter in their own keys, never the PIN', async () => {
    const storage = createFakeSecureStorage();
    const store = createSecurePinStore(storage);
    await store.saveVerifier(verifierFor('4831'));
    await store.saveFailedAttempts(2);
    expect([...storage.values.keys()].sort()).toEqual([ATTEMPTS_KEY, VERIFIER_KEY]);
    expect(JSON.parse(storage.values.get(VERIFIER_KEY) ?? '')).toEqual(verifierFor('4831'));
    expect(await store.loadVerifier()).toEqual(verifierFor('4831'));
    expect(await store.loadFailedAttempts()).toBe(2);
  });

  it('starts with no verifier and zero attempts', async () => {
    const store = createSecurePinStore(createFakeSecureStorage());
    expect(await store.loadVerifier()).toBeNull();
    expect(await store.loadFailedAttempts()).toBe(0);
  });

  it('invalidates the PIN by clearing verifier and counter', async () => {
    const storage = createFakeSecureStorage();
    const store = createSecurePinStore(storage);
    await store.saveVerifier(verifierFor('4831'));
    await store.saveFailedAttempts(4);
    await store.clear();
    expect(storage.values.size).toBe(0);
  });

  it('reads a verifier saved without creation date as created at 0, so it counts as expired', async () => {
    const raw = JSON.stringify({ userId: 'u', salt: 's', hash: 'h' });
    const store = createSecurePinStore(createFakeSecureStorage({ [VERIFIER_KEY]: raw }));
    expect(await store.loadVerifier()).toEqual({ salt: 's', hash: 'h', createdAt: 0 });
  });

  it.each([
    ['invalid JSON', '{'],
    ['missing hash', JSON.stringify({ userId: 'u', salt: 's' })],
    ['a numeric salt', JSON.stringify({ userId: 'u', salt: 1, hash: 'h' })],
    ['an array', JSON.stringify(['u', 's', 'h'])],
  ])('reads %s as no verifier', async (_label, raw) => {
    const store = createSecurePinStore(createFakeSecureStorage({ [VERIFIER_KEY]: raw }));
    expect(await store.loadVerifier()).toBeNull();
  });

  it.each(['abc', '-1', '1.5', ''])(
    'treats an unreadable counter %j as exhausted, never as zero',
    async (raw) => {
      const store = createSecurePinStore(createFakeSecureStorage({ [ATTEMPTS_KEY]: raw }));
      expect(await store.loadFailedAttempts()).toBeGreaterThan(1_000_000);
    },
  );

  it('reports storage on every failed operation', async () => {
    const store = createSecurePinStore({
      getItem: failing,
      setItem: failing,
      deleteItem: failing,
    });
    await expect(store.loadVerifier()).rejects.toMatchObject({ code: 'storage' });
    await expect(store.saveVerifier(verifierFor('1'))).rejects.toMatchObject({ code: 'storage' });
    await expect(store.loadFailedAttempts()).rejects.toMatchObject({ code: 'storage' });
    await expect(store.saveFailedAttempts(1)).rejects.toMatchObject({ code: 'storage' });
    await expect(store.clear()).rejects.toMatchObject({ code: 'storage' });
  });
});
