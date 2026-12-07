jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA256' },
  digestStringAsync: jest.fn(async (_algorithm: string, value: string) =>
    JSON.parse(value).length === 2 ? 'account-partition' : 'legacy-partition'),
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
  createVisitRepository: jest.fn(),
  importLegacyVisitPartition: jest.fn(),
}));
jest.mock('../../../../src/features/authentication/infrastructure/auth-services', () => ({
  getAuthServices: () => ({ loadApSession: mockSession, httpClient: { get: mockGet } }),
}));
jest.mock('../../../../src/features/authentication/presentation/auth-store', () => ({
  useAuthStore: { getState: () => mockAuth, subscribe: jest.fn() },
}));
import { secureStorage } from '../../../../src/core/storage/secure-storage';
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
const resources = {
  ruleSetId: 'rules',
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
  jest.mocked(expoSqliteDriver.exists).mockImplementation(async (name) => name === 'ap-legacy-partition.db');
  const services = await openVisitServices(context, resources);
  expect(expoSqliteDriver.open).toHaveBeenNthCalledWith(1, 'ap-account-partition.db');
  expect(expoSqliteDriver.open).toHaveBeenNthCalledWith(2, 'ap-legacy-partition.db');
  expect(importLegacyVisitPartition).toHaveBeenCalledWith(
    db, db, 'ap-legacy-partition.db', expect.any(String),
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
  mockGet
    .mockResolvedValueOnce({ data: { error: false, code: 'OK', data: { ...metadata, ruleSetId: 'rules' } } })
    .mockResolvedValueOnce({ data: { error: false, code: 'OK', data: { ...metadata, bundleId: 'contents' } } });
  await expect(getVisitServices()).rejects.toThrow('AP_RESOURCE_TRUST_UNAVAILABLE');
  expect(mockGet).toHaveBeenNthCalledWith(1, '/ap/rule-sets/current', { params: { siteId: 'site' } });
  expect(mockGet).toHaveBeenNthCalledWith(2, '/ap/content-bundles/current', { params: { siteId: 'site' } });
  expect(expoSqliteDriver.open).not.toHaveBeenCalled();
});

it('opens only for a verified resource bound to the active scope and still valid', async () => {
  const verified = { siteId: 'site', scopeHash: 'scope', validUntil: Date.now() + 60_000, evaluator: resources };
  const loadVerifiedResources = jest.fn()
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
  const loadApSession = jest.fn()
    .mockResolvedValueOnce({ kind: 'authorized', context })
    .mockResolvedValueOnce({ kind: 'scope-changed', context: { ...context, scopeHash: 'other' } })
    .mockResolvedValueOnce({ kind: 'authorized', context });
  const prepare = createVisitPreparation({
    auth: () => ({ loadApSession }),
    loadVerifiedResources: async () => ({
      siteId: 'site', scopeHash: 'scope', validUntil: Date.now() + 60_000, evaluator: resources,
    }),
    currentSubject: () => 'user',
    bindSync: async () => ({
      client: create(),
      protectOperation: async () => { throw new Error('Expected an empty queue'); },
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
      siteId: 'site', scopeHash: 'scope', validUntil: Date.now() + 60_000, evaluator: resources,
    },
    permitValidUntil: Date.now() + 30_000,
    isScopeCurrent: () => true,
  };
  const loadOfflineAccess = jest.fn()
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
