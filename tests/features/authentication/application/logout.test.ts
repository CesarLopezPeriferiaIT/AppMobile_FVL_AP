/**
 * Tests for the voluntary sign out: pending work and best-effort revocation.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createAppError } from '../../../../src/core/errors/app-error';
import { signOut } from '../../../../src/features/authentication/application/logout';
import {
  createFakeLocalData,
  createFakePinStore,
  createFakeRepository,
  createFakeTokenStore,
  createFakeUserStore,
  tokens,
  USER,
  verifierFor,
} from '../../../support/fakes';

const setup = (
  options: {
    readonly pending?: number;
    readonly revoke?: (token: string) => Promise<void>;
    readonly refresh?: (refreshToken: string) => Promise<ReturnType<typeof tokens>>;
    readonly now?: number;
  } = {},
) => {
  const repository = createFakeRepository({
    ...(options.revoke ? { revoke: options.revoke } : {}),
    ...(options.refresh ? { refresh: options.refresh } : {}),
  });
  const tokenStore = createFakeTokenStore(tokens());
  const userStore = createFakeUserStore({ user: USER, lastServerValidationAt: 1 });
  const pinStore = createFakePinStore({ verifier: verifierFor('4831') });
  const pendingSync = { count: jest.fn(async () => options.pending ?? 0) };
  const localData = createFakeLocalData();
  const deps = {
    repository,
    tokenStore,
    userStore,
    pinStore,
    pendingSync,
    localData,
    now: () => options.now ?? 0,
  };
  return { deps, repository, tokenStore, userStore, pinStore, localData };
};

const expectAllCleared = (s: ReturnType<typeof setup>) => {
  expect(s.tokenStore.current()).toBeNull();
  expect(s.userStore.current()).toBeNull();
  expect(s.pinStore.current().verifier).toBeNull();
  expect(s.localData.clearAll).toHaveBeenCalled();
};

describe('signOut', () => {
  it('renews an expired access token with the refresh token before revoking it', async () => {
    const refresh = jest.fn(async () => tokens({ accessToken: 'renovado' }));
    const s = setup({ now: 2_000_000, refresh });
    const outcome = await signOut(s.deps)();
    if (outcome.kind === 'signed-out') {
      await outcome.revocation;
    }
    expectAllCleared(s);
    expect(refresh).toHaveBeenCalledWith('refresh');
    expect(s.repository.revoke).toHaveBeenCalledWith('renovado');
  });

  it('does not renew a valid access token before revoking it', async () => {
    const s = setup({ now: 0 });
    const outcome = await signOut(s.deps)();
    if (outcome.kind === 'signed-out') {
      await outcome.revocation;
    }
    expect(s.repository.refresh).not.toHaveBeenCalled();
    expect(s.repository.revoke).toHaveBeenCalledWith('access');
  });

  it.each([
    ['without network', createAppError('network', 'offline')],
    ['with a rejected session', createAppError('unauthorized', 'x', 401, 'SESION_INVALIDA')],
  ])('still clears everything when the renewal fails %s, without revoking', async (_l, error) => {
    const refresh = jest.fn(async () => Promise.reject(error));
    const s = setup({ now: 2_000_000, refresh });
    const outcome = await signOut(s.deps)();
    expect(outcome.kind).toBe('signed-out');
    if (outcome.kind === 'signed-out') {
      await expect(outcome.revocation).resolves.toBeUndefined();
    }
    expectAllCleared(s);
    expect(s.repository.revoke).not.toHaveBeenCalled();
  });

  it('clears tokens, PIN and user and revokes the session with the access token', async () => {
    const s = setup();
    const outcome = await signOut(s.deps)();
    expect(outcome.kind).toBe('signed-out');
    expectAllCleared(s);
    expect(s.repository.revoke).toHaveBeenCalledWith('access');
  });

  it.each([
    ['without network', createAppError('network', 'offline')],
    ['when the server fails', createAppError('unknown', 'boom', 500)],
  ])('still signs out locally %s and the revocation never rejects', async (_label, error) => {
    const s = setup({
      revoke: async () => {
        throw error;
      },
    });
    const outcome = await signOut(s.deps)();
    expectAllCleared(s);
    if (outcome.kind !== 'signed-out') {
      throw new Error('expected signed-out');
    }
    await expect(outcome.revocation).resolves.toBeUndefined();
  });

  it('does not wait for a slow revocation', async () => {
    const s = setup({ revoke: () => new Promise<void>(() => undefined) });
    await signOut(s.deps)();
    expectAllCleared(s);
  });

  it('asks before erasing when there is pending work, and erases nothing', async () => {
    const s = setup({ pending: 3 });
    expect(await signOut(s.deps)()).toEqual({ kind: 'pending-sync', pendingItems: 3 });
    expect(s.tokenStore.current()).not.toBeNull();
    expect(s.pinStore.current().verifier).not.toBeNull();
    expect(s.repository.revoke).not.toHaveBeenCalled();
  });

  it('signs out with pending work when forced', async () => {
    const s = setup({ pending: 3 });
    expect((await signOut(s.deps)({ force: true })).kind).toBe('signed-out');
    expectAllCleared(s);
  });

  it('does not call the server when there is no session token', async () => {
    const s = setup();
    await s.tokenStore.clear();
    await signOut(s.deps)();
    expect(s.repository.revoke).not.toHaveBeenCalled();
    expectAllCleared(s);
  });

  it('still clears everything when the stored tokens cannot be read', async () => {
    const s = setup();
    const deps = {
      ...s.deps,
      tokenStore: {
        ...s.tokenStore,
        load: async () => {
          throw createAppError('storage', 'unreadable');
        },
      },
    };
    expect((await signOut(deps)()).kind).toBe('signed-out');
    expect(s.pinStore.current().verifier).toBeNull();
  });
});

describe('signOut when the device cannot erase everything', () => {
  it('reports storage when the local database cannot be erased, after clearing the session', async () => {
    const s = setup();
    s.localData.clearAll.mockRejectedValueOnce(new Error('database busy'));
    await expect(signOut(s.deps)()).rejects.toMatchObject({ code: 'storage' });
    expect(s.tokenStore.current()).toBeNull();
    expect(s.repository.revoke).not.toHaveBeenCalled();
  });

  it('tries every store, reports storage and does not revoke', async () => {
    const s = setup();
    const deps = {
      ...s.deps,
      pinStore: {
        ...s.pinStore,
        clear: async () => {
          throw new Error('keychain unavailable');
        },
      },
    };
    await expect(signOut(deps)()).rejects.toMatchObject({ code: 'storage' });
    expect(s.tokenStore.current()).toBeNull();
    expect(s.userStore.current()).toBeNull();
    expect(s.repository.revoke).not.toHaveBeenCalled();
  });

  it('finishes the job when retried', async () => {
    const s = setup();
    let failOnce = true;
    const deps = {
      ...s.deps,
      pinStore: {
        ...s.pinStore,
        clear: async () => {
          if (failOnce) {
            failOnce = false;
            throw new Error('keychain busy');
          }
          await s.pinStore.clear();
        },
      },
    };
    await expect(signOut(deps)()).rejects.toMatchObject({ code: 'storage' });
    expect((await signOut(deps)()).kind).toBe('signed-out');
    expect(s.pinStore.current().verifier).toBeNull();
  });
});
