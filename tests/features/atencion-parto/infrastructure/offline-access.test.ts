/**
 * Trabajo sin conexión de punta a punta en la app: permiso firmado con Ed25519 real, almacenamiento seguro
 * en memoria y reinicio de la app simulado recargando los módulos.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */

import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { testParameters, testRulePayload } from '../../../support/rule-package';

type AuthState = { status: string; user: { id: string } | null };
type Services =
  typeof import('../../../../src/features/atencion-parto/infrastructure/visit-services');

const HOUR = 3_600_000;
const mockVault = new Map<string, string>();
const mockSession = jest.fn();
const mockListeners = new Set<(current: AuthState, previous: AuthState) => void>();
let mockAuth: AuthState = { status: 'locked', user: { id: 'medico-1' } };
let mockTrigger: (() => Promise<unknown>) | undefined;
const mockResources = jest.fn();
const mockStoredRules = jest.fn();
const mockParameterCopy = jest.fn();
const published = {
  ruleSetId: 'AP-base-1.5.0',
  parameters: {
    parsed: testParameters,
    source: testRulePayload.parametros as Record<string, unknown>,
  },
};

jest.mock('expo-network', () => ({
  addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
}));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: async (_algorithm: string, value: string) =>
    jest.requireActual('node:crypto').createHash('sha256').update(value).digest('hex'),
  randomUUID: () => 'uuid',
}));
jest.mock('../../../../src/core/config/environment', () => ({
  getEnvironment: () => ({ appEnvironment: 'dev' }),
}));
jest.mock('../../../../src/core/storage/secure-storage', () => ({
  secureStorage: {
    getItem: async (key: string) =>
      mockVault.get(key) ?? (key.endsWith('.key') ? 'a'.repeat(64) : null),
    setItem: async (key: string, value: string) => void mockVault.set(key, value),
    deleteItem: async (key: string) => void mockVault.delete(key),
  },
}));
jest.mock('../../../../src/features/offline/infrastructure/expo-sqlite-driver', () => ({
  expoSqliteDriver: {
    exists: async () => false,
    open: async () => ({
      first: async () => ({ cipher_version: '4' }),
      exec: async () => undefined,
      close: async () => undefined,
    }),
  },
}));
jest.mock('../../../../src/features/offline/infrastructure/migrations', () => ({
  runMigrations: jest.fn(),
}));
jest.mock('../../../../src/features/atencion-parto/infrastructure/sqlite-visit-repository', () => ({
  createVisitRepository: () => ({
    list: async () => [],
    save: async () => undefined,
    delivery: async () => [],
    nextOperation: async () => null,
    readParameterCopy: async () => null,
    replaceParameterCopy: async (...args: unknown[]) => mockParameterCopy(...args),
    close: async () => undefined,
  }),
  importLegacyVisitPartition: jest.fn(),
}));
jest.mock('../../../../src/features/atencion-parto/infrastructure/resource-repository', () => ({
  loadCurrentResources: (...args: unknown[]) => mockResources(...args),
  loadStoredRuleSet: (...args: unknown[]) => mockStoredRules(...args),
}));
jest.mock('../../../../src/features/authentication/infrastructure/auth-services', () => ({
  getAuthServices: () => ({
    loadApSession: mockSession,
    httpClient: {},
    onSyncTrigger: (run: () => Promise<unknown>) => {
      mockTrigger = run;
      return () => undefined;
    },
  }),
}));
jest.mock('../../../../src/features/authentication/presentation/auth-store', () => ({
  useAuthStore: {
    getState: () => mockAuth,
    subscribe: (listener: (current: AuthState, previous: AuthState) => void) => {
      mockListeners.add(listener);
      return () => mockListeners.delete(listener);
    },
  },
}));

let privateKey: KeyObject;
let now: number;

const setAuth = (next: AuthState) => {
  const previous = mockAuth;
  mockAuth = next;
  mockListeners.forEach((listener) => listener(next, previous));
};
const settle = async () => {
  for (let i = 0; i < 40; i += 1) await Promise.resolve();
};

const issue = (subject = 'medico-1', ttl = 24 * HOUR, apiKey = 'instalacion-1') => {
  const context = {
    subject,
    siteId: 'fvl-dev',
    scopeHash: 'b'.repeat(64),
    capabilities: ['ap:visit:write'],
    compatibility: { sessionContractVersion: 1 as const },
  };
  const issuedAt = Date.now();
  const claims = JSON.stringify([
    'fvl.ap.offline.v1',
    'ap-offline-dev',
    'dev',
    subject,
    context.siteId,
    context.scopeHash,
    createHash('sha256').update(apiKey).digest('hex'),
    issuedAt,
    issuedAt + ttl,
  ]);
  return {
    ...context,
    offlinePermit: {
      keyId: 'ap-offline-dev',
      issuedAt,
      expiresAt: issuedAt + ttl,
      signature: sign(null, Buffer.from(claims), privateKey).toString('hex'),
    },
  };
};

const online = (context = issue()) =>
  mockSession.mockResolvedValue({ kind: 'authorized', context });
const offline = () => mockSession.mockResolvedValue({ kind: 'unavailable' });

/** Arranca la app como proceso nuevo: memoria limpia, mismo almacenamiento seguro. */
const launch = (): Services => {
  mockListeners.clear();
  mockAuth = { status: 'checking', user: null };
  let services: Services | undefined;
  jest.isolateModules(() => {
    jest.requireActual('../../../support/rule-package').installTestRulePackage();
    services = jest.requireActual(
      '../../../../src/features/atencion-parto/infrastructure/visit-services',
    );
  });
  services!.subscribeOfflineAccess();
  setAuth({ status: 'checking', user: { id: 'medico-1' } });
  setAuth({ status: 'locked', user: { id: 'medico-1' } });
  return services!;
};
const unlock = async (id = 'medico-1') => {
  setAuth({ status: 'authenticated', user: { id } });
  await settle();
};
const at = (time: number) => jest.setSystemTime(time);

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['performance', 'nextTick', 'queueMicrotask', 'setImmediate'] });
  now = Date.parse('2026-12-24T13:00:00Z');
  at(now);
  const pair = generateKeyPairSync('ed25519');
  privateKey = pair.privateKey;
  process.env.EXPO_PUBLIC_API_HOST = 'https://api.example.com';
  process.env.EXPO_PUBLIC_AP_OFFLINE_SIGNING_KEY_ID = 'ap-offline-dev';
  process.env.EXPO_PUBLIC_AP_OFFLINE_PUBLIC_KEY_HEX = pair.publicKey
    .export({ format: 'der', type: 'spki' })
    .subarray(-32)
    .toString('hex');
  mockVault.clear();
  mockVault.set('fvl.installation-api-key', 'instalacion-1');
  mockSession.mockReset();
  mockResources.mockReset().mockResolvedValue({
    ...published,
    validUntil: now + 90 * 24 * HOUR,
  });
  mockStoredRules.mockReset().mockResolvedValue(published);
  mockParameterCopy.mockReset();
});

afterEach(() => {
  jest.useRealTimers();
  delete process.env.EXPO_PUBLIC_API_HOST;
  delete process.env.EXPO_PUBLIC_AP_OFFLINE_SIGNING_KEY_ID;
  delete process.env.EXPO_PUBLIC_AP_OFFLINE_PUBLIC_KEY_HEX;
});

const eligibility = {
  eg_semanas: 37,
  eg_dias: 2,
  embarazo_gemelar: false,
  cesarea_previa: false,
  presentacion: 'Cefálica',
};

it('starts and saves a new visit offline after signing in online, without having opened AP', async () => {
  const app = launch();
  online();
  await unlock();
  offline();
  const services = await app.getVisitServices();
  const visit = services.create();
  expect(visit.siteId).toBe('fvl-dev');
  await expect(services.save(visit, eligibility, 'P-01')).resolves.toMatchObject({ kind: 'saved' });
});

it('opens offline after a restart with the clinical parameters of the stored rules (HU-34)', async () => {
  online();
  launch();
  await unlock();
  offline();
  const restarted = launch();
  await unlock();
  await expect(restarted.getVisitServices()).resolves.toBeDefined();
  expect(mockParameterCopy).toHaveBeenCalledWith(
    'fvl-dev',
    JSON.stringify(published.parameters.source),
  );
});

it('stays blocked offline when the stored rules have no valid clinical parameters (HU-34)', async () => {
  online();
  launch();
  await unlock();
  offline();
  mockStoredRules.mockResolvedValue({ ruleSetId: 'AP-base-1.5.0', parameters: null });
  const restarted = launch();
  await unlock();
  await expect(restarted.getVisitServices()).rejects.toThrow('AP_PARAMETERS_NOT_DOWNLOADED');
});

it('keeps working offline after the app is closed and the phone sleeps', async () => {
  online();
  launch();
  await unlock();
  offline();
  at(now + 5 * HOUR);
  const restarted = launch();
  await unlock();
  const services = await restarted.getVisitServices();
  expect(services.create().subject).toBe('medico-1');
  // El equipo duerme: avanza el reloj, no el contador monotónico.
  at(now + 8 * HOUR);
  expect(services.create().subject).toBe('medico-1');
  await expect(restarted.getVisitServices()).resolves.toBeDefined();
});

it('blocks when the permit expires, also after a restart', async () => {
  online();
  const app = launch();
  await unlock();
  offline();
  const services = await app.getVisitServices();
  at(now + 24 * HOUR);
  expect(() => services.create()).toThrow('AUTH_REQUIRED');
  await expect(app.getVisitServices()).rejects.toThrow('AP_OFFLINE_PERMIT_UNAVAILABLE');
  const restarted = launch();
  await unlock();
  await expect(restarted.getVisitServices()).rejects.toThrow('AP_OFFLINE_PERMIT_UNAVAILABLE');
});

it('does not revive a permit by setting the clock back', async () => {
  online();
  launch();
  await unlock();
  offline();
  at(now + 20 * HOUR);
  const second = launch();
  await unlock();
  await second.getVisitServices();
  at(now + 2 * HOUR);
  await expect(second.getVisitServices()).rejects.toThrow('AP_OFFLINE_PERMIT_UNAVAILABLE');
  const third = launch();
  await unlock();
  await expect(third.getVisitServices()).rejects.toThrow('AP_OFFLINE_PERMIT_UNAVAILABLE');
});

it('forgets the permit on sign out and never shares it with another account or installation', async () => {
  online();
  const app = launch();
  await unlock();
  expect(mockVault.has('fvl.ap.offline-access')).toBe(true);
  offline();
  await unlock('medico-2');
  await expect(app.getVisitServices()).rejects.toThrow('AP_OFFLINE_PERMIT_UNAVAILABLE');
  mockVault.set('fvl.installation-api-key', 'instalacion-2');
  const reinstalled = launch();
  await unlock();
  await expect(reinstalled.getVisitServices()).rejects.toThrow('AP_OFFLINE_PERMIT_UNAVAILABLE');
  setAuth({ status: 'unauthenticated', user: null });
  await settle();
  expect(mockVault.has('fvl.ap.offline-access')).toBe(false);
});

it.each(['forbidden', 'installation-revoked', 'reauth-required'])(
  'forgets the permit when the server answers %s',
  async (kind) => {
    online();
    const app = launch();
    await unlock();
    mockSession.mockResolvedValue({ kind });
    await expect(app.getVisitServices()).rejects.toThrow(/^AP_/);
    await settle();
    expect(mockVault.has('fvl.ap.offline-access')).toBe(false);
    offline();
    await expect(app.getVisitServices()).rejects.toThrow('AP_OFFLINE_PERMIT_UNAVAILABLE');
  },
);

it('rejects a stored permit that was tampered with or is damaged', async () => {
  online();
  launch();
  await unlock();
  offline();
  const body = JSON.parse(mockVault.get('fvl.ap.offline-access')!);
  body.context.offlinePermit.expiresAt += HOUR;
  for (const stored of [JSON.stringify(body), '{', '{"context":{}}']) {
    mockVault.set('fvl.ap.offline-access', stored);
    const app = launch();
    await unlock();
    await expect(app.getVisitServices()).rejects.toThrow('AP_OFFLINE_PERMIT_UNAVAILABLE');
  }
});

it('renews the permit when the network returns, at most once an hour, also for an open visit', async () => {
  online();
  const app = launch();
  await unlock();
  offline();
  const open = await app.getVisitServices();
  const calls = mockSession.mock.calls.length;
  await mockTrigger!();
  await settle();
  expect(mockSession).toHaveBeenCalledTimes(calls);
  at(now + 20 * HOUR);
  online();
  await mockTrigger!();
  await settle();
  expect(mockSession).toHaveBeenCalledTimes(calls + 1);
  expect(JSON.parse(mockVault.get('fvl.ap.offline-access')!).context.offlinePermit.issuedAt).toBe(
    now + 20 * HOUR,
  );
  await open.close();
  offline();
  at(now + 40 * HOUR);
  await expect(app.getVisitServices()).resolves.toBeDefined();
});

it('needs the clinical rules on the device and stores no clinical data nor credentials', async () => {
  online();
  launch();
  await unlock();
  const stored = mockVault.get('fvl.ap.offline-access')!;
  expect(Object.keys(JSON.parse(stored)).sort()).toEqual(['context', 'lastSeenAt', 'validUntil']);
  expect(stored).not.toContain('instalacion-1');
  expect(stored.length).toBeLessThan(2048);
  offline();
  mockStoredRules.mockRejectedValue(new Error('AP_RULES_NOT_DOWNLOADED'));
  const app = launch();
  await unlock();
  await expect(app.getVisitServices()).rejects.toThrow('AP_RULES_NOT_DOWNLOADED');
});
