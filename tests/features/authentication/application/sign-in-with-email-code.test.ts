/**
 * Tests for the email code sign in use case.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createAppError } from '../../../../src/core/errors/app-error';
import type { EmailCodeSignInResult } from '../../../../src/features/authentication/application/ports';
import { signInWithEmailCode } from '../../../../src/features/authentication/application/sign-in-with-email-code';
import type { EmailCodePolicy } from '../../../../src/features/authentication/domain/email-code-policy';
import {
  createFakePinStore,
  createFakeTokenStore,
  createFakeUserStore,
  tokens,
  user,
  USER,
  verifierFor,
} from '../../../support/fakes';

const NOW = 7_000;
const POLICY: EmailCodePolicy = {
  length: 6,
  charset: 'numeric',
  resendAfterMs: 60_000,
};

const result = (overrides: Partial<EmailCodeSignInResult> = {}): EmailCodeSignInResult => ({
  tokens: tokens(),
  user: USER,
  isNewAccount: true,
  ...overrides,
});

const setup = (
  options: {
    readonly verify?: () => Promise<EmailCodeSignInResult>;
    readonly enrolledUser?: typeof USER;
    readonly withPin?: boolean;
  } = {},
) => {
  const verifyCode = jest.fn(options.verify ?? (async () => result()));
  const tokenStore = createFakeTokenStore();
  const userStore = createFakeUserStore(
    options.enrolledUser ? { user: options.enrolledUser, lastServerValidationAt: 1 } : null,
  );
  const pinStore = createFakePinStore({
    verifier: options.withPin ? verifierFor('4831') : null,
    attempts: 3,
  });
  const run = signInWithEmailCode({
    emailCodes: { verifyCode },
    tokenStore,
    userStore,
    pinStore,
    policy: POLICY,
    now: () => NOW,
  });
  return { run, verifyCode, tokenStore, userStore, pinStore };
};

describe('signInWithEmailCode', () => {
  it('verifies the normalized email and code', async () => {
    const { run, verifyCode } = setup();
    await run({ email: ' Ana@Ejemplo.TEST ', code: ' 123 456 ' });
    expect(verifyCode).toHaveBeenCalledWith('ana@ejemplo.test', '123456');
  });

  it('stores the session and the user and asks for a PIN on a new device', async () => {
    const { run, tokenStore, userStore, pinStore } = setup();
    expect(await run({ email: 'ana@ejemplo.test', code: '123456' })).toEqual({
      kind: 'signed-in',
      user: USER,
    });
    expect(tokenStore.current()).toEqual(tokens());
    expect(userStore.current()).toEqual({ user: USER, lastServerValidationAt: NOW });
    expect(pinStore.current().attempts).toBe(0);
  });

  it('always asks for a new PIN, even when the device has one', async () => {
    const { run, pinStore } = setup({ enrolledUser: USER, withPin: true });
    expect(await run({ email: 'ana@ejemplo.test', code: '123456' })).toMatchObject({});
    expect(pinStore.current().attempts).toBe(0);
  });

  it('never stores a password', async () => {
    const { run, tokenStore, userStore } = setup();
    await run({ email: 'ana@ejemplo.test', code: '123456' });
    expect(JSON.stringify([tokenStore.current(), userStore.current()])).not.toMatch(/password/i);
  });

  it('replaces the session and the user when a different email signs in', async () => {
    const other = user({ id: 'otro', email: 'otro@x.co' });
    const { run, tokenStore, userStore, pinStore } = setup({ enrolledUser: other, withPin: true });
    await tokenStore.save(tokens({ accessToken: 'del-anterior' }));
    expect(await run({ email: 'ana@ejemplo.test', code: '123456' })).toEqual({
      kind: 'signed-in',
      user: USER,
    });
    expect(tokenStore.current()).toEqual(tokens());
    expect(userStore.current()).toEqual({ user: USER, lastServerValidationAt: NOW });
    expect(pinStore.current().attempts).toBe(0);
  });

  it.each([
    ['an invalid email', 'ana@', '123456'],
    ['a short code', 'ana@ejemplo.test', '12345'],
    ['letters in a numeric code', 'ana@ejemplo.test', '12a456'],
  ])('rejects %s without calling the service', async (_label, email, code) => {
    const { run, verifyCode } = setup();
    await expect(run({ email, code })).rejects.toMatchObject({ code: 'invalid-input' });
    expect(verifyCode).not.toHaveBeenCalled();
  });

  it.each([
    ['I', 'account-inactive'],
    ['C', 'account-pending'],
    ['D', 'account-disabled'],
  ] as const)('refuses an account with status %s', async (accountStatus, code) => {
    const { run, tokenStore } = setup({
      verify: async () => result({ user: user({ accountStatus }) }),
    });
    await expect(run({ email: 'ana@ejemplo.test', code: '123456' })).rejects.toMatchObject({
      code,
    });
    expect(tokenStore.current()).toBeNull();
  });

  it('propagates the service error', async () => {
    const error = createAppError('unauthorized', 'x', 401, 'CODIGO_EXPIRADO');
    const { run } = setup({ verify: async () => Promise.reject(error) });
    await expect(run({ email: 'ana@ejemplo.test', code: '123456' })).rejects.toBe(error);
  });
});
