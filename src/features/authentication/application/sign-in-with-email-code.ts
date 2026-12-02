/**
 * Email code sign in use cases: starting the sign in from the email screen and verifying the
 * code, storing the session in both cases.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createAppError, type AppErrorCode } from '../../../core/errors/app-error';
import { getAccountIssue, type AccountIssue } from '../domain/account-rules';
import type { AuthUser } from '../domain/auth-types';
import { getEmailIssue, normalizeEmail } from '../domain/credentials-rules';
import {
  isEmailCodeFormatValid,
  normalizeEmailCode,
  type EmailCodePolicy,
} from '../domain/email-code-policy';
import type {
  EmailCodeRepository,
  EmailCodeSignInResult,
  EnrolledUserStore,
  PinStore,
  TokenStore,
} from './ports';

export type SignInOutcome = {
  readonly kind: 'signed-in';
  readonly user: AuthUser;
};

export type EmailCodeSignIn = {
  readonly email: string;
  readonly code: string;
};

export type SignInWithEmailCodeDeps = {
  readonly emailCodes: Pick<EmailCodeRepository, 'verifyCode'>;
  readonly tokenStore: TokenStore;
  readonly userStore: EnrolledUserStore;
  readonly pinStore: PinStore;
  readonly policy: EmailCodePolicy;
  readonly now: () => number;
};

const ACCOUNT_ERROR: Readonly<Record<AccountIssue, AppErrorCode>> = {
  I: 'account-inactive',
  C: 'account-pending',
  D: 'account-disabled',
};

type CompleteSignInDeps = Pick<
  SignInWithEmailCodeDeps,
  'tokenStore' | 'userStore' | 'pinStore' | 'now'
>;

const completeSignIn = async (
  { tokenStore, userStore, pinStore, now }: CompleteSignInDeps,
  result: EmailCodeSignInResult,
): Promise<SignInOutcome> => {
  const accountIssue = getAccountIssue(result.user.accountStatus);
  if (accountIssue) {
    throw createAppError(ACCOUNT_ERROR[accountIssue], 'The account cannot sign in');
  }
  await tokenStore.save(result.tokens);
  await userStore.save({ user: result.user, lastServerValidationAt: now() });
  await pinStore.saveFailedAttempts(0);
  return { kind: 'signed-in', user: result.user };
};

export const signInWithEmailCode =
  (deps: SignInWithEmailCodeDeps) =>
  async ({ email, code }: EmailCodeSignIn): Promise<SignInOutcome> => {
    const normalizedEmail = normalizeEmail(email);
    const normalizedCode = normalizeEmailCode(code, deps.policy);
    if (getEmailIssue(normalizedEmail) || !isEmailCodeFormatValid(normalizedCode, deps.policy)) {
      throw createAppError('invalid-input', 'The email or the code are not valid');
    }
    return completeSignIn(deps, await deps.emailCodes.verifyCode(normalizedEmail, normalizedCode));
  };

export type StartEmailSignInOutcome = { readonly kind: 'code-sent' } | SignInOutcome;

export type StartEmailSignInDeps = CompleteSignInDeps & {
  readonly emailCodes: Pick<EmailCodeRepository, 'startSignIn'>;
};

export const startEmailSignIn =
  (deps: StartEmailSignInDeps) =>
  async (email: string): Promise<StartEmailSignInOutcome> => {
    const normalizedEmail = normalizeEmail(email);
    if (getEmailIssue(normalizedEmail)) {
      throw createAppError('invalid-input', 'The email is not valid');
    }
    const start = await deps.emailCodes.startSignIn(normalizedEmail);
    return start.kind === 'code-sent' ? start : completeSignIn(deps, start.session);
  };
