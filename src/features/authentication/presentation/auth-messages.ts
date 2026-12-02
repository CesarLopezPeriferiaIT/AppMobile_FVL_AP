/**
 * User-facing messages of the sign in and the PIN, in Spanish. They never
 * reveal whether an email is registered.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { isAppError } from '../../../core/errors/app-error';
import { errorMessage } from '../../../core/errors/error-catalog';
import type { EmailIssue } from '../domain/credentials-rules';

export const EMAIL_MESSAGES: Readonly<Record<EmailIssue, string>> = {
  required: errorMessage('N-06'),
  invalid: errorMessage('EX-02'),
};

export const STORAGE_MESSAGE = errorMessage('N-07');

export const PIN_MESSAGES = {
  format: errorMessage('N-08'),
  blocked: errorMessage('EX-14'),
  expired: errorMessage('EX-15'),
  tooSimple: errorMessage('EX-12'),
  mismatch: errorMessage('EX-11'),
  offlineExpired: errorMessage('N-05'),
} as const;

export const WRONG_PIN_TITLE = 'PIN incorrecto';

export const wrongPinMessage = (remaining: number): string =>
  errorMessage('EX-13', { attempts: remaining });

export const remainingAttemptsMessage = (remaining: number): string =>
  wrongPinMessage(remaining).replace(`${WRONG_PIN_TITLE}. `, '');

export const REAUTH_BANNER_MESSAGE = errorMessage('N-05');

export const LOGOUT_FAILED_MESSAGE = errorMessage('N-09');

export const toUnexpectedMessage = (error: unknown): string =>
  isAppError(error) && error.code === 'storage' ? STORAGE_MESSAGE : errorMessage('N-10');
