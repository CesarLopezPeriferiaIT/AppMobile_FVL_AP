/**
 * In-memory test doubles for the ports, so use cases and adapters can be
 * tested without the device keychain or a backend.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  AxiosError,
  create,
  type AxiosAdapter,
  type AxiosInstance,
  type AxiosResponse,
} from 'axios';

import {
  createInstallationKeyStore,
  type InstallationKeyStore,
} from '../../src/core/security/installation-key-store';
import type { SecureStorage } from '../../src/core/storage/secure-storage';
import type {
  AuthRepository,
  EnrolledUser,
  EnrolledUserStore,
  PinHasher,
  PinStore,
  PinVerifier,
  TokenStore,
} from '../../src/features/authentication/application/ports';
import type { AuthTokens, AuthUser } from '../../src/features/authentication/domain/auth-types';
import { createLegacyCredentialCleaner } from '../../src/features/authentication/infrastructure/legacy-credential-cleaner';

export type FakeSecureStorage = SecureStorage & {
  readonly values: Map<string, string>;
};

export const createFakeSecureStorage = (
  initial: Readonly<Record<string, string>> = {},
): FakeSecureStorage => {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => {
      values.set(key, value);
    },
    deleteItem: async (key) => {
      values.delete(key);
    },
  };
};

export type FakeTokenStore = TokenStore & {
  readonly current: () => AuthTokens | null;
};

export const createFakeTokenStore = (initial: AuthTokens | null = null): FakeTokenStore => {
  let stored = initial;
  return {
    current: () => stored,
    load: async () => stored,
    save: async (tokens) => {
      stored = tokens;
    },
    clear: async () => {
      stored = null;
    },
  };
};

const notStubbed = (name: string): Error => new Error(`${name} was not stubbed in this test`);

export const createFakeRepository = (overrides: Partial<AuthRepository> = {}): AuthRepository => ({
  refresh: jest.fn(async (_refreshToken: string): Promise<AuthTokens> => {
    throw notStubbed('refresh');
  }),
  revoke: jest.fn(async (_refreshToken: string): Promise<void> => undefined),
  ...overrides,
});

export const USER: AuthUser = {
  id: 'u-1',
  email: 'ana@fvl.co',
  name: 'Ana',
  accountStatus: 'A',
};

export const user = (overrides: Partial<AuthUser> = {}): AuthUser => ({ ...USER, ...overrides });

export type FakeUserStore = EnrolledUserStore & {
  readonly current: () => EnrolledUser | null;
};

export const createFakeUserStore = (initial: EnrolledUser | null = null): FakeUserStore => {
  let stored = initial;
  return {
    current: () => stored,
    load: async () => stored,
    save: async (enrolled) => {
      stored = enrolled;
    },
    clear: async () => {
      stored = null;
    },
  };
};

export type FakePinStore = PinStore & {
  readonly current: () => { readonly verifier: PinVerifier | null; readonly attempts: number };
};

export const createFakePinStore = (
  initial: { readonly verifier?: PinVerifier | null; readonly attempts?: number } = {},
): FakePinStore => {
  let verifier = initial.verifier ?? null;
  let attempts = initial.attempts ?? 0;
  return {
    current: () => ({ verifier, attempts }),
    loadVerifier: async () => verifier,
    saveVerifier: async (next) => {
      verifier = next;
    },
    loadFailedAttempts: async () => attempts,
    saveFailedAttempts: async (next) => {
      attempts = next;
    },
    clear: async () => {
      verifier = null;
      attempts = 0;
    },
  };
};

// Hash de prueba legible y determinista; el real usa expo-crypto (crypto-pin-hasher.ts).
export const fakeHasher: PinHasher = {
  createSalt: async () => 'salt',
  hash: async (pin, salt) => `hash(${salt}:${pin})`,
};

export const verifierFor = (pin: string, createdAt = 1): PinVerifier => ({
  salt: 'salt',
  hash: `hash(salt:${pin})`,
  createdAt,
});

export type FakeMarker = {
  readonly exists: () => Promise<boolean>;
  readonly create: () => Promise<void>;
  readonly present: () => boolean;
};

// Por defecto el marcador ya existe: la mayoría de las pruebas simulan arranques normales, no reinstalaciones.
export const createFakeMarker = (initiallyPresent = true): FakeMarker => {
  let present = initiallyPresent;
  return {
    present: () => present,
    exists: async () => present,
    create: async () => {
      present = true;
    },
  };
};

export type FakeLocalData = {
  readonly clearAll: jest.Mock<Promise<void>, []>;
};

export const createFakeLocalData = (): FakeLocalData => ({
  clearAll: jest.fn(async () => undefined),
});

export const failing = async (): Promise<never> => {
  throw new Error('device storage failed');
};

export const tokens = (overrides: Partial<AuthTokens> = {}): AuthTokens => ({
  accessToken: 'access',
  refreshToken: 'refresh',
  expiresAt: 1_000_000,
  ...overrides,
});

export type RecordedRequest = {
  readonly url: string | undefined;
  readonly method: string | undefined;
  readonly headers: Readonly<Record<string, unknown>>;
  readonly data: unknown;
};

export type Responder = (
  request: RecordedRequest,
) => Promise<Pick<AxiosResponse, 'status' | 'data'>>;

// Adaptador en memoria para axios real: se prueban interceptores y errores sin red.
export const createRecordingAdapter = (
  respond: Responder,
): { readonly adapter: AxiosAdapter; readonly requests: RecordedRequest[] } => {
  const requests: RecordedRequest[] = [];
  const adapter: AxiosAdapter = async (config) => {
    const request: RecordedRequest = {
      url: config.url,
      method: config.method,
      headers: config.headers.toJSON(),
      data: typeof config.data === 'string' ? JSON.parse(config.data) : config.data,
    };
    requests.push(request);
    const { status, data } = await respond(request);
    // status 0 simula que el servidor nunca respondió (sin red o timeout).
    if (status === 0) {
      throw new AxiosError('Network Error', 'ERR_NETWORK', config);
    }
    const response: AxiosResponse = { status, data, statusText: '', headers: {}, config };
    if (status >= 400) {
      throw new AxiosError('Request failed', 'ERR_BAD_RESPONSE', config, null, response);
    }
    return response;
  };
  return { adapter, requests };
};

export const createRecordingHttp = (
  respond: Responder,
): { readonly http: AxiosInstance; readonly requests: RecordedRequest[] } => {
  const { adapter, requests } = createRecordingAdapter(respond);
  return { http: create({ adapter }), requests };
};

export const CREDENTIAL_KEY = 'fvl.auth.credential';
export const INSTALLATION_API_KEY = 'fvl.installation-api-key';

export type FakeLegacyCredential = { readonly clear: () => Promise<void> } & {
  readonly raw: () => string | null;
};

export const createFakeLegacyCredential = (present = false): FakeLegacyCredential => {
  const storage = createFakeSecureStorage(present ? { [CREDENTIAL_KEY]: '{"email":"x"}' } : {});
  return {
    ...createLegacyCredentialCleaner(storage),
    raw: () => storage.values.get(CREDENTIAL_KEY) ?? null,
  };
};

export type FakeInstallationKey = InstallationKeyStore & {
  readonly raw: () => string | null;
};

export const createFakeInstallationKey = (initial: string | null = null): FakeInstallationKey => {
  const storage = createFakeSecureStorage(initial ? { [INSTALLATION_API_KEY]: initial } : {});
  return {
    ...createInstallationKeyStore(storage),
    raw: () => storage.values.get(INSTALLATION_API_KEY) ?? null,
  };
};
