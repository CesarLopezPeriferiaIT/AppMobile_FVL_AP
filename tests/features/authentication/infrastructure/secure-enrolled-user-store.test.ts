/**
 * Tests for the enrolled user store: round trip, corrupt data and storage errors.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createSecureEnrolledUserStore } from '../../../../src/features/authentication/infrastructure/secure-enrolled-user-store';
import { createFakeSecureStorage, failing, user, USER } from '../../../support/fakes';

const KEY = 'fvl.auth.enrolled-user';
const enrolled = { user: USER, lastServerValidationAt: 42 };

describe('createSecureEnrolledUserStore', () => {
  it('saves, loads and clears the enrolled user under a single key', async () => {
    const storage = createFakeSecureStorage();
    const store = createSecureEnrolledUserStore(storage);
    await store.save(enrolled);
    expect([...storage.values.keys()]).toEqual([KEY]);
    expect(await store.load()).toEqual(enrolled);
    await store.clear();
    expect(await store.load()).toBeNull();
  });

  it('keeps a user without name', async () => {
    const store = createSecureEnrolledUserStore(createFakeSecureStorage());
    await store.save({ user: user({ name: null }), lastServerValidationAt: 1 });
    expect((await store.load())?.user.name).toBeNull();
  });

  it.each([
    ['invalid JSON', '{'],
    ['no validation time', JSON.stringify({ user: USER })],
    ['no user', JSON.stringify({ lastServerValidationAt: 1 })],
    ['a user without id', JSON.stringify({ user: { ...USER, id: 3 }, lastServerValidationAt: 1 })],
    [
      'an unknown account status',
      JSON.stringify({ user: { ...USER, accountStatus: 'Z' }, lastServerValidationAt: 1 }),
    ],
    ['a numeric name', JSON.stringify({ user: { ...USER, name: 5 }, lastServerValidationAt: 1 })],
  ])('reads %s as no user', async (_label, raw) => {
    const store = createSecureEnrolledUserStore(createFakeSecureStorage({ [KEY]: raw }));
    expect(await store.load()).toBeNull();
  });

  it.each(['load', 'clear'] as const)('reports storage when %s fails', async (operation) => {
    const store = createSecureEnrolledUserStore({
      getItem: failing,
      setItem: failing,
      deleteItem: failing,
    });
    await expect(store[operation]()).rejects.toMatchObject({ code: 'storage' });
  });

  it('reports storage when saving fails', async () => {
    const store = createSecureEnrolledUserStore({
      getItem: failing,
      setItem: failing,
      deleteItem: failing,
    });
    await expect(store.save(enrolled)).rejects.toMatchObject({ code: 'storage' });
  });
});
