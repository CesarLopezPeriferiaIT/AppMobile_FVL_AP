/**
 * Local access use cases: enrolling a PIN and unlocking with it; a blocked or expired PIN
 * also discards the session tokens.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createAppError } from '../../../core/errors/app-error';
import {
  constantTimeEqual,
  isPinExpired,
  isPinFormatValid,
  isSimplePin,
  remainingAttempts,
} from '../domain/pin-rules';
import type { SecurityPolicy } from '../domain/security-policy';
import { isOfflineWindowExpired } from '../domain/session-rules';
import type { EnrolledUserStore, PinHasher, PinStore, TokenStore } from './ports';

// rejected: no son exactamente 4 dígitos. too-simple: secuencia prohibida por la política.
export type EnrollPinOutcome =
  { readonly kind: 'enrolled' } | { readonly kind: 'rejected' } | { readonly kind: 'too-simple' };

export type UnlockOutcome =
  | { readonly kind: 'unlocked' }
  | { readonly kind: 'wrong'; readonly remainingAttempts: number }
  | { readonly kind: 'blocked' }
  | { readonly kind: 'offline-expired' }
  | { readonly kind: 'pin-expired' }
  | { readonly kind: 'not-enrolled' };

export type PinAccessDeps = {
  readonly pinStore: PinStore;
  readonly hasher: PinHasher;
  readonly userStore: EnrolledUserStore;
  readonly now: () => number;
};

export type EnrollPinDeps = PinAccessDeps & {
  readonly policy: Pick<SecurityPolicy, 'simplePinPatterns'>;
};

type DiscardPinAccessDeps = {
  readonly pinStore: PinStore;
  readonly tokenStore: TokenStore;
};

const discardPinAccess = async ({ pinStore, tokenStore }: DiscardPinAccessDeps): Promise<void> => {
  await Promise.all([pinStore.clear(), tokenStore.clear()]);
};

export type UnlockWithPinDeps = PinAccessDeps & {
  readonly tokenStore: TokenStore;
  readonly policy: Pick<SecurityPolicy, 'maxPinAttempts' | 'offlineMaxDays' | 'pinValidityDays'>;
};

export const enrollPin =
  ({ pinStore, hasher, userStore, now, policy }: EnrollPinDeps) =>
  async (pin: string): Promise<EnrollPinOutcome> => {
    if (!isPinFormatValid(pin)) {
      return { kind: 'rejected' };
    }
    if (isSimplePin(pin, policy.simplePinPatterns)) {
      return { kind: 'too-simple' };
    }
    const enrolled = await userStore.load();
    if (!enrolled) {
      throw createAppError('unknown', 'There is no enrolled user to protect with a PIN');
    }
    const salt = await hasher.createSalt();
    const hash = await hasher.hash(pin, salt);
    await pinStore.saveVerifier({ salt, hash, createdAt: now() });
    await pinStore.saveFailedAttempts(0);
    return { kind: 'enrolled' };
  };

export const unlockWithPin =
  ({ pinStore, hasher, userStore, tokenStore, now, policy }: UnlockWithPinDeps) =>
  async (pin: string): Promise<UnlockOutcome> => {
    // Bloqueado, solo un código nuevo en línea y un PIN nuevo reponen el acceso.
    const block = async (): Promise<UnlockOutcome> => {
      await discardPinAccess({ pinStore, tokenStore });
      return { kind: 'blocked' };
    };
    const [verifier, enrolled] = await Promise.all([pinStore.loadVerifier(), userStore.load()]);
    if (!verifier || !enrolled) {
      return { kind: 'not-enrolled' };
    }
    if (isPinExpired(verifier.createdAt, now(), policy.pinValidityDays)) {
      await discardPinAccess({ pinStore, tokenStore });
      return { kind: 'pin-expired' };
    }
    const failedBefore = await pinStore.loadFailedAttempts();
    if (failedBefore >= policy.maxPinAttempts) {
      return block();
    }
    const failed = failedBefore + 1;
    // Se cuenta el intento antes de comparar: cerrar la app a mitad de la verificación no lo devuelve.
    await pinStore.saveFailedAttempts(failed);
    const candidate = await hasher.hash(pin, verifier.salt);
    if (!constantTimeEqual(candidate, verifier.hash)) {
      if (failed >= policy.maxPinAttempts) {
        return block();
      }
      return { kind: 'wrong', remainingAttempts: remainingAttempts(failed, policy.maxPinAttempts) };
    }
    await pinStore.saveFailedAttempts(0);
    if (isOfflineWindowExpired(enrolled.lastServerValidationAt, now(), policy.offlineMaxDays)) {
      return { kind: 'offline-expired' };
    }
    return { kind: 'unlocked' };
  };
