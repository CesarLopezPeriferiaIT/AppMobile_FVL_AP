/**
 * Tests for the single refresh attempt: it stores the new tokens, records the
 * server validation and classifies failures without deleting anything.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createAppError } from '../../../../src/core/errors/app-error';
import {
  attemptRefresh,
  recordServerValidation,
  refreshSession,
} from '../../../../src/features/authentication/application/refresh-session';
import {
  createFakeRepository,
  createFakeTokenStore,
  createFakeUserStore,
  tokens,
  USER,
} from '../../../support/fakes';

const NOW = 50_000;
const renewed = tokens({ accessToken: 'renewed', expiresAt: NOW + 3_600_000 });

const setup = (
  refresh: (token: string) => Promise<ReturnType<typeof tokens>>,
  initial = tokens(),
) => {
  const tokenStore = createFakeTokenStore(initial);
  const userStore = createFakeUserStore({ user: USER, lastServerValidationAt: 1 });
  const run = refreshSession({
    repository: createFakeRepository({ refresh }),
    tokenStore,
    userStore,
    now: () => NOW,
  });
  return { run, tokenStore, userStore };
};

describe('refreshSession', () => {
  it('stores the renewed tokens and records the server validation', async () => {
    const { run, tokenStore, userStore } = setup(async () => renewed);
    expect(await run()).toBe('refreshed');
    expect(tokenStore.current()).toEqual(renewed);
    expect(userStore.current()?.lastServerValidationAt).toBe(NOW);
  });

  it('is rejected without a refresh token and never calls the backend', async () => {
    const refresh = jest.fn(async () => renewed);
    const { run } = setup(refresh, tokens({ refreshToken: null }));
    expect(await run()).toBe('rejected');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('is rejected when nothing is stored', async () => {
    const tokenStore = createFakeTokenStore(null);
    const run = refreshSession({
      repository: createFakeRepository(),
      tokenStore,
      userStore: createFakeUserStore(),
      now: () => NOW,
    });
    expect(await run()).toBe('rejected');
  });

  it('is rejected when the server answers unauthorized, keeping the old tokens', async () => {
    const { run, tokenStore } = setup(async () => {
      throw createAppError('unauthorized', 'revoked', 401);
    });
    expect(await run()).toBe('rejected');
    expect(tokenStore.current()).toEqual(tokens());
  });

  it.each([
    ['network', createAppError('network', 'offline')],
    ['invalid-response', createAppError('invalid-response', 'bad')],
    ['a non AppError', new Error('boom')],
  ])('is unavailable on %s, keeping the old tokens', async (_label, error) => {
    const { run, tokenStore, userStore } = setup(async () => {
      throw error;
    });
    expect(await run()).toBe('unavailable');
    expect(tokenStore.current()).toEqual(tokens());
    expect(userStore.current()?.lastServerValidationAt).toBe(1);
  });
});

describe('recordServerValidation', () => {
  it('does nothing when no user is enrolled', async () => {
    const userStore = createFakeUserStore(null);
    await recordServerValidation(userStore, NOW);
    expect(userStore.current()).toBeNull();
  });
});

describe('attemptRefresh', () => {
  const attempt = (
    refresh: (token: string) => Promise<ReturnType<typeof tokens>>,
    initial = tokens(),
  ) => {
    const tokenStore = createFakeTokenStore(initial);
    const run = attemptRefresh({
      repository: createFakeRepository({ refresh }),
      tokenStore,
      userStore: createFakeUserStore({ user: USER, lastServerValidationAt: 1 }),
      now: () => NOW,
    });
    return { run, tokenStore };
  };

  it('stores the rotated access and refresh tokens before reporting success', async () => {
    const rotated = tokens({ accessToken: 'a-2', refreshToken: 'r-2', expiresAt: NOW + 900_000 });
    const { run, tokenStore } = attempt(async () => rotated, tokens({ refreshToken: 'r-1' }));
    expect(await run()).toEqual({ outcome: 'refreshed', sessionInvalid: false });
    expect(tokenStore.current()).toEqual(rotated);
  });

  it.each([
    ['SESION_INVALIDA', createAppError('unauthorized', 'x', 401, 'SESION_INVALIDA')],
    ['CUENTA_NO_ACTIVA', createAppError('account-inactive', 'x', 403, 'CUENTA_NO_ACTIVA')],
  ])('marks the session invalid on %s', async (_label, error) => {
    const { run, tokenStore } = attempt(async () => {
      throw error;
    });
    expect(await run()).toEqual({ outcome: 'rejected', sessionInvalid: true });
    expect(tokenStore.current()).toEqual(tokens());
  });

  it.each([
    ['TOKEN_INVALIDO', createAppError('unauthorized', 'x', 401, 'TOKEN_INVALIDO')],
    ['an unauthorized error without codigo', createAppError('unauthorized', 'x', 401)],
  ])('rejects without marking the session invalid on %s', async (_label, error) => {
    const { run } = attempt(async () => {
      throw error;
    });
    expect(await run()).toEqual({ outcome: 'rejected', sessionInvalid: false });
  });

  it.each([
    ['no network', createAppError('network', 'x')],
    ['RATE_LIMIT_EXCEDIDO', createAppError('rate-limited', 'x', 429, 'RATE_LIMIT_EXCEDIDO')],
    ['ERROR_INTERNO', createAppError('unknown', 'x', 500, 'ERROR_INTERNO')],
  ])('reports unavailable on %s', async (_label, error) => {
    const { run } = attempt(async () => {
      throw error;
    });
    expect(await run()).toEqual({ outcome: 'unavailable', sessionInvalid: false });
  });

  it('rejects without calling the server when there is no refresh token', async () => {
    const refresh = jest.fn(async () => tokens());
    const { run } = attempt(refresh, tokens({ refreshToken: null }));
    expect(await run()).toEqual({ outcome: 'rejected', sessionInvalid: false });
    expect(refresh).not.toHaveBeenCalled();
  });
});
