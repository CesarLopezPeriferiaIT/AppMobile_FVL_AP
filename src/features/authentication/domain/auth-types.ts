/**
 * Types of the authenticated session: the token set, the states a session can
 * be in, and the user returned by the backend together with the tokens.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export type AuthTokens = {
  readonly accessToken: string;
  readonly refreshToken: string | null;
  readonly expiresAt: number;
};

export type AuthStatus =
  'checking' | 'unauthenticated' | 'pin-setup' | 'locked' | 'authenticated' | 'misconfigured';

// Independiente del acceso local: solo dice si se puede sincronizar con el servidor.
export type SyncStatus = 'sync-ok' | 'reauth-required';

// A activa, I inactiva, C pendiente de confirmación, D desactivada por intentos fallidos.
export type AccountStatus = 'A' | 'I' | 'C' | 'D';

export type AuthUser = {
  readonly id: string;
  readonly email: string;
  readonly name: string | null;
  readonly accountStatus: AccountStatus;
};
