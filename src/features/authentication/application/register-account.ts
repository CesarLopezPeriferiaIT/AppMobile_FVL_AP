/**
 * Registration and email confirmation use cases, with local validation before calling the
 * backend.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createAppError } from '../../../core/errors/app-error';
import { getEmailIssue, normalizeEmail } from '../domain/credentials-rules';
import {
  isEmailCodeFormatValid,
  normalizeEmailCode,
  type EmailCodePolicy,
} from '../domain/email-code-policy';
import type { Registration } from '../domain/registration';
import type { RegistrationRepository } from './ports';

const isRegistrationComplete = (registration: Registration): boolean =>
  getEmailIssue(normalizeEmail(registration.email)) === null &&
  registration.termsAccepted &&
  Number.isInteger(registration.roleCode) &&
  registration.roleCode > 0 &&
  registration.departmentCode.length > 0 &&
  registration.municipalityCode.startsWith(registration.departmentCode);

const invalidInput = () => createAppError('invalid-input', 'The registration is not valid');

export const registerAccount =
  ({ registration }: { readonly registration: Pick<RegistrationRepository, 'register'> }) =>
  async (input: Registration): Promise<void> => {
    if (!isRegistrationComplete(input)) {
      throw invalidInput();
    }
    await registration.register({ ...input, email: normalizeEmail(input.email) });
  };

export type ConfirmEmailDeps = {
  readonly registration: Pick<RegistrationRepository, 'confirmEmail'>;
  readonly policy: EmailCodePolicy;
};

export const confirmEmail =
  ({ registration, policy }: ConfirmEmailDeps) =>
  async (email: string, code: string): Promise<void> => {
    const normalizedEmail = normalizeEmail(email);
    const normalizedCode = normalizeEmailCode(code, policy);
    if (
      getEmailIssue(normalizedEmail) !== null ||
      !isEmailCodeFormatValid(normalizedCode, policy)
    ) {
      throw invalidInput();
    }
    await registration.confirmEmail(normalizedEmail, normalizedCode);
  };
