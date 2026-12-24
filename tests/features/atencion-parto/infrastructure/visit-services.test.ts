import { secureStorage } from '../../../../src/core/storage/secure-storage';
import * as publications from '../../../../src/features/atencion-parto/infrastructure/resource-repository';
import * as permits from '../../../../src/features/atencion-parto/infrastructure/offline-permit';
import { getResourceTrustPolicy } from '../../../../src/features/atencion-parto/infrastructure/resource-trust-policy';
import { expoSqliteDriver } from '../../../../src/features/offline/infrastructure/expo-sqlite-driver';
import {
  createVisitRepository,
  importLegacyVisitPartition,
} from '../../../../src/features/atencion-parto/infrastructure/sqlite-visit-repository';
import {
  getVisitServices,
  createVisitPreparation,
  openVisitServices as openServices,
} from '../../../../src/features/atencion-parto/infrastructure/visit-services';
import { inspectResourceManifest } from '../../../../src/features/atencion-parto/infrastructure/resource-repository';
import { pendingInstitutionalTransport } from '../../../../src/features/atencion-parto/infrastructure/ap-sync-transport';
import type { VisitOperation } from '../../../../src/features/atencion-parto/domain/sync-contract';
import { create } from 'axios';
import { testParameters, testRulePayload } from '../../../support/rule-package';
jest.mock('expo-network', () => ({
  addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
}));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA256' },
  digestStringAsync: jest.fn(async (_algorithm: string, value: string) =>
    value.startsWith('[')
      ? JSON.parse(value).length === 2
        ? 'account-partition'
        : 'legacy-partition'
      : 'installation-binding',
  ),
  randomUUID: jest.fn(() => 'uuid'),
}));
jest.mock('../../../../src/core/config/environment', () => ({
  getEnvironment: () => ({ appEnvironment: 'dev' }),
}));
jest.mock('../../../../src/core/storage/secure-storage', () => ({
  secureStorage: {
    getItem: jest.fn(async () => 'a'.repeat(64)),
    setItem: jest.fn(),
    deleteItem: jest.fn(),
  },
}));
jest.mock('../../../../src/features/offline/infrastructure/expo-sqlite-driver', () => ({
  expoSqliteDriver: { exists: jest.fn(async () => false), open: jest.fn() },
}));
jest.mock('../../../../src/features/offline/infrastructure/migrations', () => ({
  runMigrations: jest.fn(),
}));
jest.mock('../../../../src/features/atencion-parto/infrastructure/sqlite-visit-repository', () => ({
  ...jest.requireActual(
    '../../../../src/features/atencion-parto/infrastructure/sqlite-visit-repository',
  ),
  createVisitRepository: jest.fn(),
  importLegacyVisitPartition: jest.fn(),
}));
jest.mock('../../../../src/features/authentication/infrastructure/auth-services', () => ({
  getAuthServices: () => ({ loadApSession: mockSession, httpClient: { get: mockGet } }),
}));
jest.mock('../../../../src/features/authentication/presentation/auth-store', () => ({
  useAuthStore: { getState: () => mockAuth, subscribe: jest.fn() },
}));

let mockAuth = { status: 'authenticated', user: { id: 'user' } };
const openVisitServices = (
  context: Parameters<typeof openServices>[0],
  resources: Parameters<typeof openServices>[1],
) =>
  openServices(context, resources, () =>
    mockAuth.status === 'authenticated' ? mockAuth.user.id : null,
  );
const mockSession = jest.fn();
const mockGet = jest.fn();
const context = {
  subject: 'user',
  siteId: 'site',
  capabilities: ['ap:visit:read', 'ap:visit:write'],
  scopeHash: 'scope',
  compatibility: { sessionContractVersion: 1 as const },
};
// Parámetros clínicos del paquete descargado (HU-34): la app no trae valores propios.
const resources = {
  ruleSetId: 'rules',
  parameters: testParameters,
  parametersSource: testRulePayload.parametros as Record<string, unknown>,
  evaluate: () => ({
    errors: [],
    alerts: [],
    eligible: true,
    nextScreen: 'P-02' as const,
    complete: false,
  }),
};
const db = {
  first: jest.fn(async () => ({ cipher_version: '4' })),
  exec: jest.fn(),
  close: jest.fn(),
};
const repository = {
  delivery: jest.fn(async () => [{ visitId: 'uuid', remaining: 1, state: 'pending' }]),
  readModuleBundle: jest.fn<Promise<string | null>, [string]>(),
  replaceModuleBundle: jest.fn(),
  readParameterCopy: jest.fn<Promise<string | null>, [string]>(async () => null),
  replaceParameterCopy: jest.fn(),
  list: jest.fn(async () => []),
  get: jest.fn(async () => null),
  save: jest.fn(),
  nextOperation: jest.fn(async () => null),
  close: jest.fn(),
};

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth = { status: 'authenticated', user: { id: 'user' } };
  jest.mocked(expoSqliteDriver.exists).mockResolvedValue(false);
  jest.mocked(secureStorage.getItem).mockResolvedValue('a'.repeat(64));
  jest
    .mocked(expoSqliteDriver.open)
    .mockResolvedValue(db as unknown as Awaited<ReturnType<typeof expoSqliteDriver.open>>);
  jest
    .mocked(createVisitRepository)
    .mockReturnValue(repository as unknown as ReturnType<typeof createVisitRepository>);
  db.first.mockResolvedValue({ cipher_version: '4' });
});

it('opens the account-owned encrypted partition and permits the same owner across site contexts', async () => {
  const services = await openVisitServices(context, resources);
  expect(expoSqliteDriver.open).toHaveBeenCalledWith('ap-account-partition.db');
  const visit = services.create();
  expect(visit).toMatchObject({ subject: 'user', siteId: 'site', screen: 'P-01' });
  expect(await services.list()).toEqual([]);
  expect(await services.get('visit')).toBeNull();
  await services.save(visit, {});
  await services.save({ ...visit, siteId: 'other' }, {});
  expect(repository.save).toHaveBeenCalledTimes(2);
  expect(() => services.save({ ...visit, subject: 'another-user' }, {})).toThrow('FORBIDDEN');
  mockAuth = { status: 'locked', user: { id: 'user' } };
  expect(() => services.list()).toThrow('AUTH_REQUIRED');
  await services.close();
  expect(() => services.create()).toThrow('AUTH_REQUIRED');
});

it('evaluates each visit with the rule package it started with', async () => {
  const services = await openVisitServices(context, resources);
  const visit = services.create();
  expect(visit.ruleSetId).toBe('rules');
  await expect(services.save(visit, {})).resolves.toMatchObject({ kind: 'saved' });
  // Una visita abierta con otro paquete no usa el vigente de la sesión: el motor real exige los datos de P-01.
  const pinned = await services.save({ ...visit, ruleSetId: 'paquete-anterior' }, {});
  expect(pinned.kind).toBe('invalid');
  expect(repository.save).toHaveBeenCalledTimes(1);
  await services.close();
});

it('no abre AP sin parámetros clínicos válidos descargados de la BD (HU-34)', async () => {
  const withoutParameters = { ruleSetId: resources.ruleSetId, evaluate: resources.evaluate };
  const closes = repository.close.mock.calls.length;
  await expect(openVisitServices(context, withoutParameters)).rejects.toThrow(
    'AP_PARAMETERS_NOT_DOWNLOADED',
  );
  expect(repository.close).toHaveBeenCalledTimes(closes + 1);
});

it('preserves an existing partition when its key is unavailable and closes on cipher failure', async () => {
  jest.mocked(expoSqliteDriver.exists).mockResolvedValue(true);
  jest.mocked(secureStorage.getItem).mockResolvedValue(null);
  await expect(openVisitServices(context, resources)).rejects.toThrow('PARTITION_KEY_UNAVAILABLE');
  expect(expoSqliteDriver.open).not.toHaveBeenCalled();
  jest.mocked(secureStorage.getItem).mockResolvedValue('a'.repeat(64));
  db.first.mockResolvedValue({ cipher_version: '' });
  await expect(openVisitServices(context, resources)).rejects.toThrow('CIPHER_UNAVAILABLE');
  expect(db.close).toHaveBeenCalled();
});

it('imports an existing site partition into the account partition and leaves its source intact', async () => {
  jest
    .mocked(expoSqliteDriver.exists)
    .mockImplementation(async (name) => name === 'ap-legacy-partition.db');
  const services = await openVisitServices(context, resources);
  expect(expoSqliteDriver.open).toHaveBeenNthCalledWith(1, 'ap-account-partition.db');
  expect(expoSqliteDriver.open).toHaveBeenNthCalledWith(2, 'ap-legacy-partition.db');
  expect(importLegacyVisitPartition).toHaveBeenCalledWith(
    db,
    db,
    'ap-legacy-partition.db',
    expect.any(String),
  );
  expect(db.close).toHaveBeenCalledTimes(1);
  await services.close();
});

it('requires matching identity and verified publication, not a capability grant', async () => {
  await expect(openVisitServices({ ...context, subject: 'other' }, resources)).rejects.toThrow(
    'AUTH_REQUIRED',
  );
  mockSession.mockResolvedValueOnce({ kind: 'unavailable' });
  await expect(getVisitServices()).rejects.toThrow('AP_SESSION_UNAVAILABLE');
  const metadata = {
    siteId: 'site',
    version: '1.0.0',
    validFrom: '2020-01-01T00:00:00Z',
    validUntil: '2099-01-01T00:00:00Z',
  };
  mockSession.mockResolvedValueOnce({ kind: 'authorized', context });
  mockGet.mockResolvedValueOnce({
    data: { error: false, code: 'OK', data: { ...metadata, bundleId: 'contents' } },
  });
  await expect(getVisitServices()).rejects.toThrow('AP_RESOURCE_TRUST_UNAVAILABLE');
  // Abrir AP no consulta el motor de reglas: solo los contenidos.
  expect(mockGet).toHaveBeenCalledTimes(1);
  expect(mockGet).toHaveBeenCalledWith('/ap/content-bundles/current', {
    params: { siteId: 'site' },
  });
  expect(expoSqliteDriver.open).not.toHaveBeenCalled();
});

it('opens only for a verified resource bound to the active scope and still valid', async () => {
  const verified = {
    siteId: 'site',
    scopeHash: 'scope',
    validUntil: Date.now() + 60_000,
    evaluator: resources,
  };
  const loadVerifiedResources = jest
    .fn()
    .mockResolvedValueOnce({ ...verified, scopeHash: 'other' })
    .mockResolvedValueOnce({ ...verified, validUntil: 0 })
    .mockResolvedValueOnce(verified);
  mockSession.mockResolvedValue({ kind: 'authorized', context: { ...context, capabilities: [] } });
  const prepare = createVisitPreparation({
    auth: () => ({ loadApSession: mockSession }),
    loadVerifiedResources,
    currentSubject: () => 'user',
  });
  await expect(prepare()).rejects.toThrow('AP_RESOURCE_SCOPE_INVALID');
  await expect(prepare()).rejects.toThrow('AP_RESOURCE_SCOPE_INVALID');
  expect(expoSqliteDriver.open).not.toHaveBeenCalled();
  const services = await prepare();
  expect(services.create()).toMatchObject({ subject: 'user', siteId: 'site', ruleSetId: 'rules' });
  await services.close();
  mockSession.mockReset();
});

it('validates manifest shape and keeps the unconfigured sync transport unavailable', async () => {
  const get = jest
    .fn()
    .mockResolvedValueOnce({ data: { error: false, data: { ruleSetId: 'rules' } } })
    .mockResolvedValueOnce({ data: {} });
  expect(await inspectResourceManifest({ get })).toBe('rules');
  await expect(inspectResourceManifest({ get })).rejects.toThrow('INVALID_RESOURCE_MANIFEST');
  await expect(pendingInstitutionalTransport.send({} as VisitOperation)).rejects.toThrow(
    'AP_SYNC_CONTRACT_PENDING',
  );
});

it('revalidates the original online scope before processing the protected queue', async () => {
  const loadApSession = jest
    .fn()
    .mockResolvedValueOnce({ kind: 'authorized', context })
    .mockResolvedValueOnce({ kind: 'scope-changed', context: { ...context, scopeHash: 'other' } })
    .mockResolvedValueOnce({ kind: 'authorized', context });
  const prepare = createVisitPreparation({
    auth: () => ({ loadApSession }),
    loadVerifiedResources: async () => ({
      siteId: 'site',
      scopeHash: 'scope',
      validUntil: Date.now() + 60_000,
      evaluator: resources,
    }),
    currentSubject: () => 'user',
    bindSync: async () => ({
      client: create(),
      protectOperation: async () => {
        throw new Error('Expected an empty queue');
      },
      isScopeCurrent: () => true,
    }),
  });
  const services = await prepare();
  await expect(services.syncPending!()).rejects.toThrow('AP_REAUTH_REQUIRED');
  expect(repository.nextOperation).not.toHaveBeenCalled();
  await services.syncPending!();
  expect(loadApSession).toHaveBeenLastCalledWith(context.scopeHash);
  expect(repository.nextOperation).toHaveBeenCalledTimes(1);
  await services.close();
});

it('uses a verified local permit only on unavailability and rejects it once expired or revoked', async () => {
  const loadApSession = jest.fn().mockResolvedValue({ kind: 'unavailable' });
  const permit = {
    context,
    resources: {
      siteId: 'site',
      scopeHash: 'scope',
      validUntil: Date.now() + 60_000,
      evaluator: resources,
    },
    permitValidUntil: Date.now() + 30_000,
    isScopeCurrent: () => true,
  };
  const loadOfflineAccess = jest
    .fn()
    .mockResolvedValueOnce({ ...permit, permitValidUntil: Date.now() - 1 })
    .mockResolvedValueOnce(permit);
  const prepare = createVisitPreparation({
    auth: () => ({ loadApSession }),
    loadVerifiedResources: jest.fn(),
    currentSubject: () => 'user',
    loadOfflineAccess,
  });
  await expect(prepare()).rejects.toThrow('AP_RESOURCE_SCOPE_INVALID');
  expect(expoSqliteDriver.open).not.toHaveBeenCalled();
  const services = await prepare();
  expect(services.create().subject).toBe('user');
  expect(services.syncPending).toBeUndefined();
  await services.close();
  loadApSession.mockResolvedValueOnce({ kind: 'installation-revoked' });
  await expect(prepare()).rejects.toThrow('AP_INSTALLATION_REVOKED');
  expect(loadOfflineAccess).toHaveBeenCalledTimes(2);
});

afterEach(() => {
  jest.restoreAllMocks();
  delete process.env.EXPO_PUBLIC_AP_RESOURCE_TRUST_POLICY;
  delete process.env.EXPO_PUBLIC_AP_OFFLINE_SIGNING_KEY_ID;
  delete process.env.EXPO_PUBLIC_AP_OFFLINE_PUBLIC_KEY_HEX;
  delete process.env.EXPO_PUBLIC_AP_DOCKER_PERMIT_HEX;
  delete process.env.EXPO_PUBLIC_API_HOST;
});

it('reads the active copy without another download and invalidates it after explicit denial', async () => {
  process.env.EXPO_PUBLIC_AP_RESOURCE_TRUST_POLICY = 'pending';
  const service = await openVisitServices(context, resources);
  let stored: string | null = null;
  repository.readModuleBundle.mockImplementation(async () => stored);
  repository.replaceModuleBundle.mockImplementation(async (_site, body) => {
    stored = body;
  });
  mockSession.mockResolvedValue({ kind: 'authorized', context });
  const manifest = jest.spyOn(publications, 'loadModuleManifest').mockResolvedValue({
    siteId: 'site',
    bundleId: 'b',
    version: '1',
    validFrom: '2020-01-01',
    validUntil: '2099-01-01',
    items: [
      {
        contentId: 'index',
        version: '1',
        mediaType: 'application/json',
        digest: { algorithm: 'sha-256', value: '0'.repeat(64) },
      },
    ],
  });
  const artifact = jest.spyOn(publications, 'loadModuleArtifact').mockResolvedValue(
    Uint8Array.from(
      Buffer.from(
        JSON.stringify({
          resourceType: 'ap-offline-module',
          schemaVersion: '1.0',
          title: 'Prueba',
          blocks: [{ kind: 'text', text: 'Contenido' }],
        }),
      ),
    ),
  );
  expect(await service.offlineModules()).toBeNull();
  const [one, two] = await Promise.all([service.downloadModules(), service.downloadModules()]);
  expect(one).toEqual(two);
  expect(await service.offlineModules()).toEqual(one);
  expect(artifact).toHaveBeenCalledTimes(1);
  mockSession.mockResolvedValueOnce({ kind: 'unavailable' });
  await expect(service.downloadModules()).rejects.toThrow('AP_SESSION_UNAVAILABLE');
  manifest.mockRejectedValueOnce(new Error('AP_CONTENTS_UNAVAILABLE'));
  await expect(service.downloadModules()).rejects.toThrow('AP_CONTENTS_UNAVAILABLE');
  expect(await service.offlineModules()).toEqual(one);
  manifest.mockRejectedValueOnce(new Error('AP_ACCESS_DENIED'));
  await expect(service.downloadModules()).rejects.toThrow('AP_ACCESS_DENIED');
  expect(await service.offlineModules()).toBeNull();
  for (const field of ['subject', 'siteId', 'scopeHash']) {
    mockSession.mockResolvedValueOnce({
      kind: 'authorized',
      context: { ...context, [field]: 'other' },
    });
    await expect(service.downloadModules()).rejects.toThrow('AP_REAUTH_REQUIRED');
  }
  await service.close();
});

it('keeps observers and retries scoped and deduplicates concurrent manual sync', async () => {
  const revalidate = jest.fn(async () => undefined);
  const isScopeCurrent = jest.fn(() => true);
  const service = await openServices(context, resources, () => context.subject, {
    client: create(),
    protectOperation: jest.fn(),
    revalidate,
    isScopeCurrent,
  });
  const listener = jest.fn();
  const unsubscribe = service.observeDelivery(listener);
  await Promise.all([service.syncPending!(), service.syncPending!()]);
  expect(revalidate).toHaveBeenCalledTimes(1);
  expect(listener).toHaveBeenCalled();
  await expect(service.delivery()).resolves.toMatchObject([{ inProgress: false, remaining: 1 }]);
  unsubscribe();
  listener.mockClear();
  isScopeCurrent.mockReturnValue(false);
  await expect(service.syncPending!()).rejects.toThrow('AP_REAUTH_REQUIRED');
  expect(listener).not.toHaveBeenCalled();
  await service.close();
});

it('opens AP online without an offline permit, with or without the Docker key', async () => {
  process.env.EXPO_PUBLIC_AP_DOCKER_PERMIT_HEX = '0'.repeat(64);
  mockSession.mockResolvedValue({ kind: 'authorized', context });
  const release = {
    ruleSetId: 'rules',
    ruleSetVersion: 'AP-base-1.5.0',
    parameters: {
      parsed: testParameters,
      source: testRulePayload.parametros as Record<string, unknown>,
    },
    contentBundleId: 'test',
    contentVersion: '1',
    contentArtifactCount: 1,
    validUntil: Date.now() + 60000,
  };
  jest.spyOn(publications, 'loadCurrentResources').mockResolvedValue(release);
  process.env.EXPO_PUBLIC_API_HOST = 'http://localhost:4320';
  const local = await getVisitServices();
  expect(local.create().subject).toBe('user');
  await local.close();
  mockSession.mockResolvedValue({ kind: 'unavailable' });
  await expect(getVisitServices()).rejects.toThrow('AP_OFFLINE_PERMIT_UNAVAILABLE');
  process.env.EXPO_PUBLIC_API_HOST = 'https://api.example.com';
  await expect(getVisitServices()).rejects.toThrow('AP_SESSION_UNAVAILABLE');
  mockSession.mockResolvedValue({ kind: 'authorized', context });
  const services = await getVisitServices();
  expect(services.create().subject).toBe('user');
  await services.close();
});

it('uses an active verified permit on network loss and rejects expiry and reauthentication', async () => {
  process.env.EXPO_PUBLIC_AP_OFFLINE_SIGNING_KEY_ID = 'test';
  process.env.EXPO_PUBLIC_AP_OFFLINE_PUBLIC_KEY_HEX = '0'.repeat(64);
  const active = {
    ...context,
    offlinePermit: {
      keyId: 'test',
      signature: '0'.repeat(128),
      issuedAt: Date.now(),
      expiresAt: Date.now() + 60000,
    },
  };
  mockSession.mockResolvedValue({ kind: 'authorized', context: active });
  const loadResources = jest.spyOn(publications, 'loadCurrentResources').mockResolvedValue({
    ruleSetId: 'rules',
    ruleSetVersion: 'AP-base-1.5.0',
    parameters: {
      parsed: testParameters,
      source: testRulePayload.parametros as Record<string, unknown>,
    },
    contentBundleId: 'test',
    contentVersion: '1',
    contentArtifactCount: 1,
    validUntil: Date.now() + 60000,
  });
  let valid = true;
  jest
    .spyOn(permits, 'verifyOfflinePermit')
    .mockResolvedValueOnce(null)
    .mockResolvedValue(() => valid);
  // Un permiso inválido no bloquea el trabajo con conexión, pero no habilita el trabajo sin ella.
  const withoutPermit = await getVisitServices();
  expect(withoutPermit.create().subject).toBe('user');
  await withoutPermit.close();
  mockSession.mockResolvedValueOnce({ kind: 'unavailable' });
  await expect(getVisitServices()).rejects.toThrow('AP_OFFLINE_PERMIT_UNAVAILABLE');
  const online = await getVisitServices();
  expect(online.create().subject).toBe('user');
  await online.close();
  loadResources.mockRejectedValueOnce(new Error('AP_CONTENTS_UNAVAILABLE'));
  const cached = await getVisitServices();
  expect(cached.create().subject).toBe('user');
  await cached.close();
  mockSession.mockResolvedValue({ kind: 'unavailable' });
  const offline = await getVisitServices();
  expect(offline.create().subject).toBe('user');
  valid = false;
  expect(() => offline.create()).toThrow('AUTH_REQUIRED');
  await offline.close();
  await expect(getVisitServices()).rejects.toThrow('AP_OFFLINE_PERMIT_UNAVAILABLE');
  for (const [kind, code] of [
    ['forbidden', 'AP_ACCESS_DENIED'],
    ['reauth-required', 'AP_REAUTH_REQUIRED'],
  ] as const) {
    mockSession.mockResolvedValueOnce({ kind });
    await expect(getVisitServices()).rejects.toThrow(code);
  }
  await expect(getVisitServices()).rejects.toThrow('AP_OFFLINE_PERMIT_UNAVAILABLE');
});

it('accepts only the documented resource policies', () => {
  for (const value of ['', 'signed', 'pending']) {
    process.env.EXPO_PUBLIC_AP_RESOURCE_TRUST_POLICY = value;
    expect(getResourceTrustPolicy()).toBe(value || 'signed');
  }
  process.env.EXPO_PUBLIC_AP_RESOURCE_TRUST_POLICY = 'invalid';
  expect(getResourceTrustPolicy).toThrow('AP_RESOURCE_TRUST_POLICY_INVALID');
});
