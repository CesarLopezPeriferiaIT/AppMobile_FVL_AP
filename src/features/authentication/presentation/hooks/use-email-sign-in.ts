/**
 * Email sign in screen logic: email validation, registered email check and navigation to the
 * code or the PIN.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { errorMessage } from '../../../../core/errors/error-catalog';
import { getEmailIssue, normalizeEmail } from '../../domain/credentials-rules';
import { getAuthServices } from '../../infrastructure/auth-services';
import { EMAIL_MESSAGES, PIN_MESSAGES, REAUTH_BANNER_MESSAGE } from '../auth-messages';
import { useAuthStore, type LoginReason } from '../auth-store';
import { CAPTCHA_CHALLENGE } from '../email-sign-in-config';
import { toErrorMessage } from '../error-messages';

const GENERIC_MESSAGE = errorMessage('N-12');

const REASON_MESSAGES: Readonly<Record<LoginReason, string>> = {
  'pin-blocked': PIN_MESSAGES.blocked,
  'pin-expired': PIN_MESSAGES.expired,
  'offline-expired': PIN_MESSAGES.offlineExpired,
  'session-invalid': REAUTH_BANNER_MESSAGE,
};

export type EmailSignInController = {
  readonly email: string;
  readonly emailError: string | null;
  readonly reasonMessage: string | null;
  readonly canReturnToPin: boolean;
  readonly formError: string | null;
  readonly isSubmitting: boolean;
  readonly canSubmit: boolean;
  readonly setEmail: (value: string) => void;
  readonly onEmailBlur: () => void;
  readonly submit: () => void;
  readonly returnToPin: () => void;
  readonly confirmedMessage: string | null;
  readonly openRegistration: () => void;
};

export const useEmailSignIn = (): EmailSignInController => {
  const login = useAuthStore((state) => state.login);
  const setStatus = useAuthStore((state) => state.setStatus);
  const finishLogin = useAuthStore((state) => state.finishLogin);
  const [email, setEmailValue] = useState('');
  const [emailTouched, setEmailTouched] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { confirmed } = useLocalSearchParams<{ confirmed?: string }>();

  const normalizedEmail = normalizeEmail(email);
  const emailIssue = getEmailIssue(normalizedEmail);
  const canSubmit = !isSubmitting && emailIssue === null;

  const submit = useCallback((): void => {
    if (!canSubmit) {
      setEmailTouched(true);
      return;
    }
    setFormError(null);
    setIsSubmitting(true);
    CAPTCHA_CHALLENGE('request-code')
      .then(() => getAuthServices().startEmailSignIn(normalizedEmail))
      .then((outcome) => {
        if (outcome.kind === 'signed-in') {
          finishLogin('pin-setup', outcome.user);
          return;
        }
        router.push({
          pathname: '/email-code',
          params: { email: normalizedEmail },
        });
      })
      .catch((error: unknown) => setFormError(toErrorMessage(error, GENERIC_MESSAGE)))
      .finally(() => setIsSubmitting(false));
  }, [canSubmit, finishLogin, normalizedEmail]);

  return {
    email,
    emailError: emailTouched && emailIssue ? EMAIL_MESSAGES[emailIssue] : null,
    reasonMessage: login.reason ? REASON_MESSAGES[login.reason] : null,
    canReturnToPin: login.fromPin === true,
    formError,
    isSubmitting,
    canSubmit,
    setEmail: (value) => {
      setEmailValue(value);
      setFormError(null);
    },
    onEmailBlur: () => {
      setEmailValue((current) => normalizeEmail(current));
      setEmailTouched(true);
    },
    submit,
    returnToPin: () => setStatus('locked'),
    confirmedMessage: confirmed === '1' ? errorMessage('N-18') : null,
    openRegistration: () => router.push('/register'),
  };
};
