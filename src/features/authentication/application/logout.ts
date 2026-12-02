/**
 * Ends the session on this device: erases tokens, PIN, user and local data first, then revokes
 * the session on the server as best effort.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createAppError } from '../../../core/errors/app-error';
import type { AuthTokens } from '../domain/auth-types';
import { isExpired } from '../domain/session-rules';
import type {
  AuthRepository,
  EnrolledUserStore,
  LocalDataStore,
  PendingSyncCounter,
  PinStore,
  TokenStore,
} from './ports';

export type SignOutOutcome =
  | { readonly kind: 'pending-sync'; readonly pendingItems: number }
  // `revocation` siempre se resuelve: quien llama puede ignorarla.
  | { readonly kind: 'signed-out'; readonly revocation: Promise<void> };

export type SignOutDeps = {
  readonly repository: AuthRepository;
  readonly tokenStore: TokenStore;
  readonly userStore: EnrolledUserStore;
  readonly pinStore: PinStore;
  readonly pendingSync: PendingSyncCounter;
  readonly localData: LocalDataStore;
  readonly now: () => number;
};

const currentAccessToken = async (
  repository: AuthRepository,
  stored: AuthTokens,
  now: number,
): Promise<string> =>
  isExpired(stored, now) && stored.refreshToken
    ? (await repository.refresh(stored.refreshToken)).accessToken
    : stored.accessToken;

const revokeInBackground = (
  repository: AuthRepository,
  stored: AuthTokens | null,
  now: number,
): Promise<void> =>
  stored?.accessToken
    ? currentAccessToken(repository, stored, now)
        .then((accessToken) => repository.revoke(accessToken))
        .catch(() => undefined)
    : Promise.resolve();

// Se espera el borrado local; la revocación se devuelve envuelta para no esperarla.
const clearSession = async ({
  repository,
  tokenStore,
  userStore,
  pinStore,
  localData,
  now,
}: SignOutDeps): Promise<{ readonly revocation: Promise<void> }> => {
  const stored = await tokenStore.load().catch(() => null);
  // Se intentan todos los borrados aunque uno falle, para que reintentar termine el trabajo.
  const results = await Promise.allSettled([
    tokenStore.clear(),
    pinStore.clear(),
    userStore.clear(),
    localData.clearAll(),
  ]);
  if (results.some((result) => result.status === 'rejected')) {
    throw createAppError('storage', 'The local session could not be fully erased');
  }
  return { revocation: revokeInBackground(repository, stored ?? null, now()) };
};

export const signOut =
  (deps: SignOutDeps) =>
  async ({ force = false }: { readonly force?: boolean } = {}): Promise<SignOutOutcome> => {
    const pendingItems = await deps.pendingSync.count();
    if (pendingItems > 0 && !force) {
      return { kind: 'pending-sync', pendingItems };
    }
    const { revocation } = await clearSession(deps);
    return { kind: 'signed-out', revocation };
  };
