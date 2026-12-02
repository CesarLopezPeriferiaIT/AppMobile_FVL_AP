/**
 * Renews the tokens once with the refresh token, storing the rotated pair before going on;
 * the caller decides what a failed refresh means.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { isAppError } from '../../../core/errors/app-error';
import type { AuthRepository, EnrolledUserStore, TokenStore } from './ports';

export type RefreshOutcome = 'refreshed' | 'rejected' | 'unavailable';

export type RefreshSessionDeps = {
  readonly repository: AuthRepository;
  readonly tokenStore: TokenStore;
  readonly userStore: EnrolledUserStore;
  readonly now: () => number;
};

export const recordServerValidation = async (
  userStore: EnrolledUserStore,
  at: number,
): Promise<void> => {
  const enrolled = await userStore.load();
  if (enrolled) {
    await userStore.save({ ...enrolled, lastServerValidationAt: at });
  }
};

// sessionInvalid: el servidor declaró muerta la sesión (no basta otro refresh).
export type RefreshAttempt = {
  readonly outcome: RefreshOutcome;
  readonly sessionInvalid: boolean;
};

const SESSION_CLOSING_CODES: readonly string[] = ['SESION_INVALIDA', 'CUENTA_NO_ACTIVA'];

export const attemptRefresh =
  ({ repository, tokenStore, userStore, now }: RefreshSessionDeps) =>
  async (): Promise<RefreshAttempt> => {
    const stored = await tokenStore.load();
    if (!stored?.refreshToken) {
      return { outcome: 'rejected', sessionInvalid: false };
    }
    try {
      const renewed = await repository.refresh(stored.refreshToken);
      // El servidor rota el refresh token: se guarda el par nuevo antes de seguir, o se perdería la sesión.
      await tokenStore.save(renewed);
      await recordServerValidation(userStore, now());
      return { outcome: 'refreshed', sessionInvalid: false };
    } catch (error) {
      if (
        isAppError(error) &&
        error.serverCode &&
        SESSION_CLOSING_CODES.includes(error.serverCode)
      ) {
        return { outcome: 'rejected', sessionInvalid: true };
      }
      if (isAppError(error) && error.code === 'unauthorized') {
        return { outcome: 'rejected', sessionInvalid: false };
      }
      return { outcome: 'unavailable', sessionInvalid: false };
    }
  };

export const refreshSession = (deps: RefreshSessionDeps) => async (): Promise<RefreshOutcome> =>
  (await attemptRefresh(deps)()).outcome;
