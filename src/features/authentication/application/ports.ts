/**
 * Ports of the authentication use cases: backend repositories, secure stores, installation
 * marker, local data and pending work counter.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { AuthTokens, AuthUser } from '../domain/auth-types';
import type { Department, Municipality, Registration, Role } from '../domain/registration';

// ── Backend: renovar tokens y revocar la sesión al salir.

export type SignInResult = {
  readonly tokens: AuthTokens;
  readonly user: AuthUser;
};

export type AuthRepository = {
  readonly refresh: (refreshToken: string) => Promise<AuthTokens>;
  readonly revoke: (accessToken: string) => Promise<void>;
};

// ── Tokens del usuario entre arranques de la app.

export type TokenStore = {
  readonly load: () => Promise<AuthTokens | null>;
  readonly save: (tokens: AuthTokens) => Promise<void>;
  readonly clear: () => Promise<void>;
};

// ── Verificador del PIN, contador de intentos fallidos y hash del PIN. El PIN nunca se guarda.

export type PinVerifier = {
  readonly salt: string;
  readonly hash: string;
  readonly createdAt: number;
};

export type PinStore = {
  readonly loadVerifier: () => Promise<PinVerifier | null>;
  readonly saveVerifier: (verifier: PinVerifier) => Promise<void>;
  readonly loadFailedAttempts: () => Promise<number>;
  readonly saveFailedAttempts: (attempts: number) => Promise<void>;
  readonly clear: () => Promise<void>;
};

export type PinHasher = {
  readonly createSalt: () => Promise<string>;
  readonly hash: (pin: string, salt: string) => Promise<string>;
};

// ── Usuario enrolado en este dispositivo, para saludarlo y pedirle el PIN sin red.

export type EnrolledUser = {
  readonly user: AuthUser;
  // Última vez que el servidor validó la sesión (login o refresh exitoso); base de OFFLINE_MAX_DAYS.
  readonly lastServerValidationAt: number;
};

export type EnrolledUserStore = {
  readonly load: () => Promise<EnrolledUser | null>;
  readonly save: (enrolled: EnrolledUser) => Promise<void>;
  readonly clear: () => Promise<void>;
};

// ── Marcador que existe solo mientras existe esta instalación. En iOS el Keychain sobrevive a la
// desinstalación, así que el marcador distingue una instalación nueva de un arranque normal.

export type InstallationMarker = {
  readonly exists: () => Promise<boolean>;
  readonly create: () => Promise<void>;
};

// ── Borrado de los datos de negocio del dispositivo (la base local y su llave) al cerrar
// sesión o descartar una instalación anterior.

export type LocalDataStore = {
  readonly clearAll: () => Promise<void>;
};

// ── Cuánto trabajo local no ha llegado al servidor (entradas de la cola pendientes, enviándose o
// fallidas).

export type PendingSyncCounter = {
  readonly count: () => Promise<number>;
};

export type EmailCodeSignInResult = SignInResult & {
  readonly isNewAccount: boolean;
};

export type EmailCodeStart =
  | { readonly kind: 'code-sent' }
  | { readonly kind: 'signed-in'; readonly session: EmailCodeSignInResult };

export type EmailCodeRepository = {
  readonly requestCode: (email: string) => Promise<void>;
  readonly startSignIn: (email: string) => Promise<EmailCodeStart>;
  readonly verifyCode: (email: string, code: string) => Promise<EmailCodeSignInResult>;
};

export type CatalogRepository = {
  readonly roles: () => Promise<readonly Role[]>;
  readonly departments: () => Promise<readonly Department[]>;
  readonly municipalities: (departmentCode?: string) => Promise<readonly Municipality[]>;
};

export type RegistrationRepository = {
  readonly register: (registration: Registration) => Promise<void>;
  readonly confirmEmail: (email: string, code: string) => Promise<void>;
};
