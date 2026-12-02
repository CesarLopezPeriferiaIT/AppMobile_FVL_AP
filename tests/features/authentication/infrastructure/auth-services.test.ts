/**
 * Tests the whole session flow of the composition root with an in-memory backend and storage:
 * code, PIN, reopen, renewal, reinstall and sign out.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  MAX_PIN_ATTEMPTS,
  PIN_VALIDITY_DAYS,
} from '../../../../src/features/authentication/domain/security-policy';
import type { SyncTriggerListener } from '../../../../src/core/sync/sync-trigger';
import {
  createAuthServices,
  type AuthServices,
  type AuthServicesDeps,
} from '../../../../src/features/authentication/infrastructure/auth-services';
import { serverError } from '../../../support/backend-fixtures';
import { openCodeSession, storeBackendTokens } from '../../../support/code-session';
import {
  CREDENTIAL_KEY,
  createFakeMarker,
  createFakeSecureStorage,
  fakeHasher,
  type FakeSecureStorage,
} from '../../../support/fakes';
import { createInMemoryBackend, TEST_ENVIRONMENT } from '../../../support/in-memory-backend';
import { createTestOffline } from '../../../support/offline-fakes';

jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'after-first-unlock-this-device-only',
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

const HOUR = 3_600_000;
const PIN_VALIDITY_DAYS_MS = (PIN_VALIDITY_DAYS ?? 0) * 24 * HOUR;
const marker = createFakeMarker();

type Setup = {
  readonly storage?: FakeSecureStorage;
  readonly offline?: AuthServicesDeps['offline'];
  readonly syncTriggerSource?: AuthServicesDeps['syncTriggerSource'];
  readonly marker?: AuthServicesDeps['marker'];
};

const setup = (options: Setup = {}) => {
  const backend = createInMemoryBackend();
  const storage = options.storage ?? createFakeSecureStorage();
  const offline = options.offline ?? createTestOffline({ storage }).services;
  const clock = { now: 1_000_000 };
  const build = (overrides: Setup = {}): AuthServices =>
    createAuthServices({
      environment: TEST_ENVIRONMENT,
      offline,
      storage,
      now: () => clock.now,
      hasher: fakeHasher,
      marker: overrides.marker ?? options.marker ?? marker,
      syncTriggerSource: options.syncTriggerSource,
      httpAdapter: backend.adapter,
    });
  const services = build();
  const changes: string[] = [];
  services.subscribeSyncStatus((status) => changes.push(status));
  return { backend, storage, offline, clock, build, services, changes };
};

const signedIn = async (options: Setup = {}) => {
  const s = setup(options);
  await s.services.ensureInstallation();
  await openCodeSession(s.services);
  await storeBackendTokens(s.storage, s.clock.now);
  await s.services.enrollPin('4831');
  return s;
};

const rejectEverything = (backend: ReturnType<typeof createInMemoryBackend>): void => {
  backend.routes['/auth/refresh'] = () => serverError('TOKEN_INVALIDO');
};

describe('createAuthServices', () => {
  it('runs the whole session flow against the backend', async () => {
    const s = setup();
    const syncChanges: string[] = [];

    // 1. Ingreso con código sin PIN enrolado → crear PIN.
    expect(await s.services.bootstrap()).toEqual({ status: 'unauthenticated', user: null });
    expect(await openCodeSession(s.services)).toMatchObject({
      kind: 'signed-in',
    });
    await storeBackendTokens(s.storage, s.clock.now);
    expect(await s.services.enrollPin('4831')).toEqual({ kind: 'enrolled' });

    // 2. Cerrar y reabrir → bloqueado aunque el token venza y el refresh sea rechazado.
    s.clock.now += HOUR;
    rejectEverything(s.backend);
    const reopened = s.build();
    reopened.subscribeSyncStatus((status) => syncChanges.push(status));
    expect((await reopened.bootstrap()).status).toBe('locked');
    expect(await reopened.unlockWithPin('0000')).toEqual({ kind: 'wrong', remainingAttempts: 4 });
    expect(await reopened.unlockWithPin('4831')).toEqual({ kind: 'unlocked' });
    expect(await reopened.checkSync()).toBe('reauth-required');
    expect(s.storage.values.has('fvl.pin.verifier')).toBe(true);

    // 3. Reingreso con un código nuevo: pide un PIN nuevo.
    expect(await openCodeSession(reopened)).toMatchObject({
      kind: 'signed-in',
    });
    expect(await reopened.enrollPin('5927')).toEqual({ kind: 'enrolled' });

    // 4. Cierre de sesión: borra todo salvo la API Key de la instalación.
    const signOut = await reopened.signOut();
    expect(signOut.kind).toBe('signed-out');
    if (signOut.kind === 'signed-out') {
      await signOut.revocation;
    }
    expect([...s.storage.values.keys()]).toEqual(['fvl.installation-api-key']);
    expect((await s.build().bootstrap()).status).toBe('unauthenticated');
    expect(syncChanges).toEqual([]);
  });
});

describe('authenticated client', () => {
  it('marks reauth-required when TOKEN_INVALIDO cannot be fixed, keeping local data', async () => {
    const s = await signedIn();
    rejectEverything(s.backend);
    s.backend.routes['/patients'] = () => serverError('TOKEN_INVALIDO');
    s.clock.now += HOUR;

    await expect(s.services.httpClient.get('/patients')).rejects.toBeTruthy();

    expect(s.changes).toEqual(['reauth-required']);
    expect(s.storage.values.has('fvl.pin.verifier')).toBe(true);
    expect(s.storage.values.has('fvl.auth.access-token')).toBe(true);
  });

  it('renews the token on TOKEN_INVALIDO, retries and reports sync-ok', async () => {
    const s = await signedIn();
    s.backend.routes['/patients'] = (request) =>
      request.headers.Authorization === 'Bearer acceso-ficticio-2'
        ? { status: 200, data: { ok: true } }
        : serverError('TOKEN_INVALIDO');

    const response = await s.services.httpClient.get('/patients');

    expect(response.data).toEqual({ ok: true });
    expect(s.backend.calls('/patients').map((request) => request.headers.Authorization)).toEqual([
      'Bearer acceso-ficticio-1',
      'Bearer acceso-ficticio-2',
    ]);
    expect(s.backend.calls('/patients')[0]?.headers['X-API-Key']).toBe('api-key-1');
    expect(s.changes).toEqual(['sync-ok']);
  });
});

describe('reinstall and reconnection', () => {
  it('discards what a previous installation left after a reinstall', async () => {
    const s = await signedIn({ marker: createFakeMarker() });
    await s.offline.enqueue({ entity: 'note', operation: 'create', payload: {} });

    // El Keychain conserva los datos, pero el marcador del directorio de documentos desapareció.
    const reinstalled = s.build({ marker: createFakeMarker(false) });
    expect(await reinstalled.bootstrap()).toEqual({ status: 'unauthenticated', user: null });
    // También la base local, su llave y la API Key de la instalación anterior.
    expect(s.storage.values.size).toBe(0);
    expect(await s.offline.countPending()).toBe(0);
  });

  describe('with fake timers', () => {
    afterEach(() => jest.useRealTimers());

    it('renews an expiring session when the network comes back and publishes sync-ok', async () => {
      let emit: SyncTriggerListener = () => undefined;
      const s = await signedIn({
        syncTriggerSource: {
          subscribe: (listener) => {
            emit = listener;
            return () => undefined;
          },
        },
      });
      jest.useFakeTimers();
      const outcomes: string[] = [];
      s.services.onSyncTrigger(async () =>
        outcomes.push(await s.services.syncSession('reauth-required')),
      );

      s.clock.now += HOUR;
      emit('network-restored');
      await jest.advanceTimersByTimeAsync(600);
      expect(outcomes).toEqual(['refreshed']);
      expect(s.changes).toEqual(['sync-ok']);
    });
  });

  it('keeps reauth-required when the renewal is rejected on reconnection', async () => {
    const s = await signedIn();
    rejectEverything(s.backend);
    s.clock.now += HOUR;
    expect(await s.services.syncSession('reauth-required')).toBe('rejected');
    expect(s.changes).toEqual(['reauth-required']);
    s.clock.now += HOUR;
    expect(await s.services.syncSession('reauth-required')).toBe('rejected');
  });
});

describe('email code session', () => {
  const DAY = 24 * HOUR;

  it('opens a 60 day session with the code, asks for the PIN and never stores a password', async () => {
    const s = setup();
    await s.services.requestEmailCode('ana@ejemplo.test');
    const signIn = await s.services.signInWithEmailCode({
      email: 'ana@ejemplo.test',
      code: '123456',
    });
    expect(signIn).toMatchObject({ kind: 'signed-in' });
    expect(await s.services.enrollPin('4831')).toEqual({ kind: 'enrolled' });
    expect(s.storage.values.has(CREDENTIAL_KEY)).toBe(false);
    expect(s.storage.values.has('fvl.auth.access-token')).toBe(true);

    s.clock.now += 60 * DAY;
    const sameDay = s.build();
    expect((await sameDay.bootstrap()).status).toBe('locked');
    expect(await sameDay.unlockWithPin('4831')).toEqual({ kind: 'unlocked' });

    s.clock.now += 1;
    expect(await s.build().unlockWithPin('4831')).toEqual({ kind: 'offline-expired' });
    expect(s.storage.values.has('fvl.pin.verifier')).toBe(true);
  });
});

describe('simple PIN rule', () => {
  it.each(['1111', '1234', '9876'])('rejects %s with the active policy', async (pin) => {
    const s = setup();
    await s.services.requestEmailCode('ana@ejemplo.test');
    await s.services.signInWithEmailCode({ email: 'ana@ejemplo.test', code: '123456' });
    expect(await s.services.enrollPin(pin)).toEqual({ kind: 'too-simple' });
    expect(s.storage.values.has('fvl.pin.verifier')).toBe(false);
    expect(await s.services.enrollPin('4831')).toEqual({ kind: 'enrolled' });
  });
});

describe('PIN blocked, expired or replaced through the email shortcut', () => {
  const codeSession = async () => {
    const s = setup();
    await s.services.requestEmailCode('ana@ejemplo.test');
    await s.services.signInWithEmailCode({ email: 'ana@ejemplo.test', code: '123456' });
    await s.services.enrollPin('4831');
    return s;
  };

  const signInAgain = async (s: Awaited<ReturnType<typeof codeSession>>) => {
    s.clock.now += 60_000;
    await s.services.requestEmailCode('ana@ejemplo.test');
    return s.services.signInWithEmailCode({ email: 'ana@ejemplo.test', code: '123456' });
  };

  it.each([
    [
      'blocked',
      async (services: AuthServices) => {
        for (let attempt = 0; attempt < MAX_PIN_ATTEMPTS; attempt += 1) {
          await services.unlockWithPin('0000');
        }
      },
    ],
  ] as const)(
    'discards PIN and session tokens when %s, and asks for a code and a new PIN',
    async (_label, lose) => {
      const s = await codeSession();
      await lose(s.services);
      expect(s.storage.values.has('fvl.pin.verifier')).toBe(false);
      expect(s.storage.values.has('fvl.auth.access-token')).toBe(false);
      expect(s.storage.values.has('fvl.auth.refresh-token')).toBe(false);
      expect((await s.build().bootstrap()).status).toBe('unauthenticated');
      expect(await signInAgain(s)).toMatchObject({ kind: 'signed-in' });
      expect(await s.services.enrollPin('5927')).toEqual({ kind: 'enrolled' });
      expect(await s.services.unlockWithPin('5927')).toEqual({ kind: 'unlocked' });
    },
  );

  it('lets a different email in, replacing session and user, and asks for a new device PIN', async () => {
    const s = await codeSession();
    const before = s.storage.values.get('fvl.auth.access-token');
    s.clock.now += 1_000;
    await s.services.requestEmailCode('otra@ejemplo.test');
    const other = await s.services.signInWithEmailCode({
      email: 'otra@ejemplo.test',
      code: '123456',
    });
    expect(other).toMatchObject({
      kind: 'signed-in',
      user: { email: 'otra@ejemplo.test' },
    });
    expect(s.storage.values.get('fvl.auth.access-token')).not.toBe(before);
    expect(JSON.parse(s.storage.values.get('fvl.auth.enrolled-user') ?? '{}').user.email).toBe(
      'otra@ejemplo.test',
    );
    expect(await s.services.enrollPin('5927')).toEqual({ kind: 'enrolled' });
    expect(s.storage.values.get('fvl.pin.verifier')).not.toMatch(/ana@|otra@|simulado-/);
    expect(await s.services.unlockWithPin('4831')).toMatchObject({ kind: 'wrong' });
    expect(await s.services.unlockWithPin('5927')).toEqual({ kind: 'unlocked' });
  });

  it('keeps the PIN through the email shortcut until a new one is created', async () => {
    const s = await codeSession();
    expect(await signInAgain(s)).toMatchObject({ kind: 'signed-in' });
    expect(await s.build().unlockWithPin('4831')).toEqual({ kind: 'unlocked' });
    expect(await s.services.enrollPin('5927')).toEqual({ kind: 'enrolled' });
    expect(await s.services.unlockWithPin('4831')).toMatchObject({ kind: 'wrong' });
    expect(await s.services.unlockWithPin('5927')).toEqual({ kind: 'unlocked' });
  });

  it('discards PIN and session tokens once the PIN validity ran out', async () => {
    const s = await codeSession();
    s.clock.now += PIN_VALIDITY_DAYS_MS;
    expect(await s.services.unlockWithPin('4831')).toEqual({ kind: 'pin-expired' });
    expect(s.storage.values.has('fvl.pin.verifier')).toBe(false);
    expect(s.storage.values.has('fvl.auth.access-token')).toBe(false);
  });
});

describe('outbox connected to the session', () => {
  it('warns before signing out with pending work, then erases the local database', async () => {
    const { services, offline, storage } = await signedIn();
    await offline.enqueue({ entity: 'note', operation: 'create', payload: {} });
    await offline.enqueue({ entity: 'note', operation: 'create', payload: {} });
    expect(await services.signOut()).toEqual({ kind: 'pending-sync', pendingItems: 2 });
    expect(storage.values.has('fvl.offline.db-key')).toBe(true);

    expect((await services.signOut({ force: true })).kind).toBe('signed-out');
    expect(storage.values.has('fvl.offline.db-key')).toBe(false);
    expect(await offline.countPending()).toBe(0);
  });

  it('sends the outbox with the session token, the API key and the idempotency key', async () => {
    const s = await signedIn();
    s.backend.routes['/notes'] = () => ({ status: 201, data: { ok: true } });
    await s.offline.enqueue({ entity: 'note', operation: 'create', payload: { n: 1 } });
    expect(await s.services.syncOutbox()).toMatchObject({ sent: 1, stoppedBy: 'empty' });
    expect(s.backend.calls('/notes')[0]?.headers).toMatchObject({
      Authorization: 'Bearer acceso-ficticio-1',
      'X-API-Key': 'api-key-1',
    });
    expect(s.backend.calls('/notes')[0]?.headers['Idempotency-Key']).toEqual(expect.any(String));
    expect(await s.offline.countPending()).toBe(0);
  });

  it('stops and asks for reauthentication when the session cannot be renewed, keeping the work', async () => {
    const s = await signedIn();
    rejectEverything(s.backend);
    s.backend.routes['/notes'] = () => serverError('TOKEN_INVALIDO');
    await s.offline.enqueue({ entity: 'note', operation: 'create', payload: {} });
    s.clock.now += HOUR;
    expect(await s.services.syncOutbox()).toMatchObject({
      sent: 0,
      stoppedBy: 'reauth-required',
    });
    expect(new Set(s.changes)).toEqual(new Set(['reauth-required']));
    expect(await s.offline.countPending()).toBe(1);
  });

  it('stops as offline without network and keeps the work', async () => {
    const s = await signedIn();
    s.backend.routes['/notes'] = () => ({ status: 0, data: null });
    await s.offline.enqueue({ entity: 'note', operation: 'create', payload: {} });
    expect((await s.services.syncOutbox())?.stoppedBy).toBe('offline');
    expect(await s.offline.countPending()).toBe(1);
  });

  it('does not send anything without a session', async () => {
    const { services } = setup();
    expect(await services.syncOutbox()).toBeNull();
  });
});

describe('getAuthServices', () => {
  const original = { ...process.env };

  afterEach(() => {
    process.env = { ...original };
  });

  it('does not read the environment at import time and builds the services once', () => {
    delete process.env.EXPO_PUBLIC_APP_ENV;
    delete process.env.EXPO_PUBLIC_API_HOST;
    jest.isolateModules(() => {
      const { getAuthServices } = jest.requireActual<
        typeof import('../../../../src/features/authentication/infrastructure/auth-services')
      >('../../../../src/features/authentication/infrastructure/auth-services');

      expect(() => getAuthServices()).toThrow(/EXPO_PUBLIC_APP_ENV/);

      process.env.EXPO_PUBLIC_APP_ENV = 'dev';
      expect(() => getAuthServices()).toThrow(/EXPO_PUBLIC_API_HOST/);

      process.env.EXPO_PUBLIC_API_HOST = 'http://localhost:3000';
      const first = getAuthServices();
      expect(getAuthServices()).toBe(first);
    });
  });
});
