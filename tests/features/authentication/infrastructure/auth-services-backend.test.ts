/**
 * Tests the composition root against the real backend contract with an in-memory backend:
 * installation, OTP sign in, refresh, API key retry and sign out.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createAuthServices } from '../../../../src/features/authentication/infrastructure/auth-services';
import {
  ACCOUNT_REGISTERED_RESPONSE,
  LOGIN_CODE,
  REFRESH_RESPONSE,
  serverError,
  successEnvelope,
  type ServerErrorCode,
} from '../../../support/backend-fixtures';
import { openCodeSession, storeBackendTokens } from '../../../support/code-session';
import {
  createFakeMarker,
  createFakeSecureStorage,
  fakeHasher,
  INSTALLATION_API_KEY,
} from '../../../support/fakes';
import {
  createInMemoryBackend,
  TEST_ENVIRONMENT,
  type Route,
} from '../../../support/in-memory-backend';
import { createTestOffline } from '../../../support/offline-fakes';

const HOUR = 3_600_000;

const setup = (initial: Readonly<Record<string, string>> = {}) => {
  const backend = createInMemoryBackend();
  const storage = createFakeSecureStorage(initial);
  const clock = { now: 1_000_000 };
  const services = createAuthServices({
    environment: TEST_ENVIRONMENT,
    offline: createTestOffline({ storage }).services,
    storage,
    now: () => clock.now,
    hasher: fakeHasher,
    marker: createFakeMarker(),
    httpAdapter: backend.adapter,
  });
  const changes: string[] = [];
  services.subscribeSyncStatus((status) => changes.push(status));
  return { backend, storage, clock, services, changes };
};

const signedIn = async (initial: Readonly<Record<string, string>> = {}) => {
  const s = setup(initial);
  await openCodeSession(s.services);
  await storeBackendTokens(s.storage, s.clock.now);
  await s.services.enrollPin('4831');
  const initialKey = initial[INSTALLATION_API_KEY];
  if (initialKey === undefined) {
    s.storage.values.delete(INSTALLATION_API_KEY);
  } else {
    s.storage.values.set(INSTALLATION_API_KEY, initialKey);
  }
  s.backend.requests.length = 0;
  return s;
};

describe('installation registration', () => {
  it('registers in the background when there is no key, without X-API-Key', async () => {
    const s = setup();
    await s.services.ensureInstallation();
    expect(s.backend.calls('/installations/register')).toHaveLength(1);
    expect(s.backend.calls('/installations/register')[0]?.headers['X-API-Key']).toBeUndefined();
    expect(s.backend.calls('/installations/register')[0]?.data).toEqual({
      nombre: 'Aplicacion movil',
      tipo_cliente: 'mobile',
    });
    expect(s.storage.values.get(INSTALLATION_API_KEY)).toBe('api-key-1');
  });

  it('does not register again when a key is stored', async () => {
    const s = setup({ [INSTALLATION_API_KEY]: 'guardada' });
    await s.services.ensureInstallation();
    expect(s.backend.requests).toHaveLength(0);
  });

  it('fails without network and the next session request registers first', async () => {
    const s = await signedIn();
    s.backend.routes['/installations/register'] = () => ({ status: 0, data: null });
    await expect(s.services.ensureInstallation()).rejects.toMatchObject({ code: 'network' });

    s.backend.routes['/installations/register'] = () => ({
      status: 201,
      data: successEnvelope({ api_key: 'api-key-tarde' }),
    });
    expect(await s.services.syncSession('reauth-required')).toBe('refreshed');
    expect(s.backend.requests.map((request) => request.url)).toEqual([
      '/installations/register',
      '/installations/register',
      '/auth/refresh',
    ]);
    expect(s.backend.calls('/auth/refresh')[0]?.headers['X-API-Key']).toBe('api-key-tarde');
  });
});

describe('API key on the session requests', () => {
  it.each<ServerErrorCode>(['API_KEY_REQUERIDA', 'API_KEY_INVALIDA', 'API_KEY_REVOCADA'])(
    'on %s erases the key, registers a new one once and retries the refresh once',
    async (codigo) => {
      const s = await signedIn({ [INSTALLATION_API_KEY]: 'revocada' });
      s.backend.routes['/auth/refresh'] = (request) =>
        request.headers['X-API-Key'] === 'api-key-1'
          ? { status: 200, data: REFRESH_RESPONSE }
          : serverError(codigo);
      expect(await s.services.syncSession('reauth-required')).toBe('refreshed');
      expect(s.backend.requests.map((request) => request.url)).toEqual([
        '/auth/refresh',
        '/installations/register',
        '/auth/refresh',
      ]);
      expect(s.storage.values.get(INSTALLATION_API_KEY)).toBe('api-key-1');
    },
  );

  it('fails without more retries when the new key is also rejected', async () => {
    const s = await signedIn({ [INSTALLATION_API_KEY]: 'revocada' });
    s.backend.routes['/auth/refresh'] = () => serverError('API_KEY_REVOCADA');
    expect(await s.services.syncSession('reauth-required')).toBe('unavailable');
    expect(s.backend.calls('/auth/refresh')).toHaveLength(2);
    expect(s.backend.calls('/installations/register')).toHaveLength(1);
  });
});

describe('session renewal against the real contract', () => {
  it('stores the rotated pair and uses the new refresh token next time', async () => {
    const s = await signedIn({ [INSTALLATION_API_KEY]: 'guardada' });
    s.clock.now += HOUR;
    expect(await s.services.checkSync()).toBe('sync-ok');
    expect(s.backend.calls('/auth/refresh')[0]?.data).toEqual({
      refresh_token: 'refresh-ficticio-1',
    });
    expect(s.storage.values.get('fvl.auth.refresh-token')).toBe('refresh-ficticio-2');

    s.clock.now += HOUR;
    await s.services.checkSync();
    expect(s.backend.calls('/auth/refresh')[1]?.data).toEqual({
      refresh_token: 'refresh-ficticio-2',
    });
  });

  it('after SESION_INVALIDA closes the local session and asks for email, code and a new PIN', async () => {
    const s = await signedIn({ [INSTALLATION_API_KEY]: 'guardada' });
    s.backend.routes['/auth/refresh'] = () => serverError('SESION_INVALIDA');
    s.clock.now += HOUR;
    expect(await s.services.syncSession('sync-ok')).toBe('rejected');
    expect(s.changes[0]).toBe('session-closed');
    expect(s.storage.values.has('fvl.auth.access-token')).toBe(false);
    expect(s.storage.values.has('fvl.auth.refresh-token')).toBe(false);
    expect(s.storage.values.has('fvl.pin.verifier')).toBe(false);
    expect((await s.services.bootstrap()).status).toBe('unauthenticated');

    await s.services.syncSession('reauth-required');
    expect(s.backend.calls('/auth/refresh')).toHaveLength(1);
  });

  it('after SESION_INVALIDA on a user route renews once and closes the local session', async () => {
    const s = await signedIn({ [INSTALLATION_API_KEY]: 'guardada' });
    s.backend.routes['/auth/refresh'] = () => serverError('SESION_INVALIDA');
    s.backend.routes['/auth/me'] = () => serverError('TOKEN_INVALIDO');
    await expect(s.services.httpClient.get('/auth/me')).rejects.toBeTruthy();
    expect(s.backend.calls('/auth/refresh')).toHaveLength(1);
    expect(s.backend.calls('/auth/me')).toHaveLength(1);
    expect(s.changes).toContain('session-closed');
    expect(s.storage.values.has('fvl.auth.access-token')).toBe(false);
  });

  it('renews the expired access token once for concurrent user requests and retries them', async () => {
    const s = await signedIn({ [INSTALLATION_API_KEY]: 'guardada' });
    s.backend.routes['/auth/me'] = (request) =>
      request.headers.Authorization === 'Bearer acceso-ficticio-2'
        ? { status: 200, data: successEnvelope({ usuario: {} }) }
        : serverError('TOKEN_INVALIDO');
    const results = await Promise.all([
      s.services.httpClient.get('/auth/me'),
      s.services.httpClient.get('/auth/me'),
    ]);
    expect(results.map((response) => response.status)).toEqual([200, 200]);
    expect(s.backend.calls('/auth/refresh')).toHaveLength(1);
    expect(s.storage.values.get('fvl.auth.refresh-token')).toBe('refresh-ficticio-2');
    expect(new Set(s.changes)).toEqual(new Set(['sync-ok']));
  });

  it('keeps asking for a new code after TOKEN_INVALIDO on refresh and without network', async () => {
    const s = await signedIn({ [INSTALLATION_API_KEY]: 'guardada' });
    s.clock.now += HOUR;
    s.backend.routes['/auth/refresh'] = () => serverError('TOKEN_INVALIDO');
    expect(await s.services.syncSession('sync-ok')).toBe('rejected');
    expect(s.changes).toEqual(['reauth-required']);
    s.backend.routes['/auth/refresh'] = () => ({ status: 0, data: null });
    expect(await s.services.syncSession('reauth-required')).toBe('unavailable');
    expect(s.storage.values.has('fvl.auth.access-token')).toBe(true);
  });

  it('never closes the session when the refresh fails by network or rate limit', async () => {
    const s = await signedIn({ [INSTALLATION_API_KEY]: 'guardada' });
    s.clock.now += HOUR;
    s.backend.routes['/auth/refresh'] = () => serverError('RATE_LIMIT_EXCEDIDO');
    expect(await s.services.syncSession('sync-ok')).toBe('unavailable');
    s.backend.routes['/auth/refresh'] = () => ({ status: 0, data: null });
    expect(await s.services.syncSession('sync-ok')).toBe('unavailable');
    expect(s.changes).toEqual([]);
    expect(s.storage.values.has('fvl.auth.access-token')).toBe(true);
    expect(s.storage.values.has('fvl.auth.refresh-token')).toBe(true);
  });

  it('the authenticated client never refreshes on an API key rejection: it renews the key', async () => {
    const s = await signedIn({ [INSTALLATION_API_KEY]: 'revocada' });
    s.backend.routes['/pacientes'] = (request) =>
      request.headers['X-API-Key'] === 'api-key-1'
        ? { status: 200, data: { ok: true } }
        : serverError('API_KEY_INVALIDA');
    await expect(s.services.httpClient.get('/pacientes')).resolves.toMatchObject({ status: 200 });
    expect(s.backend.calls('/auth/refresh')).toHaveLength(0);
    expect(s.backend.calls('/installations/register')).toHaveLength(1);
  });
});

describe('email code sign in against the real contract', () => {
  const EMAIL = 'persona.prueba@ejemplo.test';

  const PROBE_CODE = '000000';

  const setupLogin = (appEnvironment: 'dev' | 'qas' | 'prd' = 'dev', probeCode = PROBE_CODE) => {
    const backend = createInMemoryBackend();
    const storage = createFakeSecureStorage({ [INSTALLATION_API_KEY]: 'guardada' });
    const services = createAuthServices({
      environment: { ...TEST_ENVIRONMENT, appEnvironment },
      offline: createTestOffline({ storage }).services,
      storage,
      now: () => 1_000_000,
      hasher: fakeHasher,
      marker: createFakeMarker(),
      httpAdapter: backend.adapter,
      probeCode: async () => probeCode,
    });
    const signIn = (code: string) => services.signInWithEmailCode({ email: EMAIL, code });
    return { backend, storage, services, signIn };
  };

  it.each(['dev', 'qas', 'prd'] as const)(
    'requests the code with POST /auth/login {email} and the API key in %s',
    async (appEnvironment) => {
      const s = setupLogin(appEnvironment);
      await s.services.requestEmailCode(EMAIL);
      const login = s.backend.calls('/auth/login');
      expect(login).toHaveLength(1);
      expect(login[0]?.data).toEqual({ email: EMAIL });
      expect(login[0]?.headers['X-API-Key']).toBe('guardada');
      expect(s.storage.values.has('fvl.auth.access-token')).toBe(false);
    },
  );

  it('signs in with POST /auth/login/code keeping a leading zero and stores the session', async () => {
    const s = setupLogin();
    const session = s.backend.routes['/auth/login/code'];
    s.backend.routes['/auth/login/code'] = (request) =>
      session?.({ ...request, data: { ...(request.data as object), codigo: LOGIN_CODE } }) ??
      serverError('ERROR_INTERNO');
    await s.services.requestEmailCode(EMAIL);
    expect(await s.signIn('012345')).toMatchObject({
      kind: 'signed-in',
      user: { email: EMAIL },
    });
    expect(s.backend.calls('/auth/login/code')[0]?.data).toEqual({
      email: EMAIL,
      codigo: '012345',
    });
    expect(s.storage.values.get('fvl.auth.access-token')).toBe('acceso-ficticio-1');
    expect(s.storage.values.get('fvl.auth.refresh-token')).toBe('refresh-ficticio-1');
    expect(await s.services.enrollPin('4831')).toEqual({ kind: 'enrolled' });
  });

  it('checks a registered email with one probe and goes on to the code screen', async () => {
    const s = setupLogin();
    expect(await s.services.startEmailSignIn(EMAIL)).toEqual({ kind: 'code-sent' });
    expect(s.backend.requests.map((request) => request.url)).toEqual([
      '/auth/login',
      '/auth/login/code',
    ]);
    expect(s.backend.calls('/auth/login/code')[0]?.data).toEqual({
      email: EMAIL,
      codigo: PROBE_CODE,
    });
    expect(s.storage.values.has('fvl.auth.access-token')).toBe(false);
  });

  it('rejects a not registered email with CODIGO_ACCESO_NO_EXISTE and stores nothing', async () => {
    const s = setupLogin();
    s.backend.unregistered.add('nadie@ejemplo.test');
    await expect(s.services.startEmailSignIn('nadie@ejemplo.test')).rejects.toMatchObject({
      serverCode: 'CODIGO_ACCESO_NO_EXISTE',
    });
    expect(s.storage.values.has('fvl.auth.access-token')).toBe(false);
    expect(s.storage.values.has('fvl.auth.enrolled-user')).toBe(false);
  });

  it('stores the session and asks for the PIN when the probe signs in by chance', async () => {
    const s = setupLogin('dev', LOGIN_CODE);
    expect(await s.services.startEmailSignIn(EMAIL)).toMatchObject({
      kind: 'signed-in',
      user: { email: EMAIL },
    });
    expect(s.storage.values.get('fvl.auth.access-token')).toBe('acceso-ficticio-1');
  });

  it('resends without probing', async () => {
    const s = setupLogin();
    await s.services.startEmailSignIn(EMAIL);
    await s.services.requestEmailCode(EMAIL);
    expect(s.backend.calls('/auth/login/code')).toHaveLength(1);
    expect(s.backend.calls('/auth/login')).toHaveLength(2);
  });

  it('resends the code by repeating POST /auth/login', async () => {
    const s = setupLogin();
    await s.services.requestEmailCode(EMAIL);
    await s.services.requestEmailCode(EMAIL);
    expect(s.backend.calls('/auth/login')).toHaveLength(2);
  });

  it.each<ServerErrorCode>([
    'CUENTA_POR_CONFIRMAR',
    'CUENTA_INACTIVA',
    'CUENTA_DESACTIVADA',
    'RATE_LIMIT_EXCEDIDO',
  ])('fails the code request with %s', async (codigo) => {
    const s = setupLogin();
    s.backend.routes['/auth/login'] = () => serverError(codigo);
    await expect(s.services.requestEmailCode(EMAIL)).rejects.toMatchObject({ serverCode: codigo });
  });

  it.each<ServerErrorCode>([
    'CODIGO_ACCESO_INVALIDO',
    'CODIGO_ACCESO_VENCIDO',
    'CODIGO_ACCESO_INVALIDADO',
    'CODIGO_ACCESO_NO_EXISTE',
    'CUENTA_POR_CONFIRMAR',
    'CUENTA_DESACTIVADA',
    'RATE_LIMIT_EXCEDIDO',
  ])('stores no session when the code answers %s', async (codigo) => {
    const s = setupLogin();
    s.backend.routes['/auth/login/code'] = () => serverError(codigo);
    await expect(s.signIn(LOGIN_CODE)).rejects.toMatchObject({ serverCode: codigo });
    expect(s.storage.values.has('fvl.auth.access-token')).toBe(false);
  });

  it('stores no session with a wrong code', async () => {
    const s = setupLogin();
    await expect(s.signIn('999999')).rejects.toMatchObject({
      serverCode: 'CODIGO_ACCESO_INVALIDO',
    });
    expect(s.storage.values.has('fvl.auth.access-token')).toBe(false);
  });

  it('reports network when the code cannot reach the backend', async () => {
    const s = setupLogin();
    s.backend.routes['/auth/login/code'] = () => ({ status: 0, data: null });
    await expect(s.signIn(LOGIN_CODE)).rejects.toMatchObject({ code: 'network' });
  });

  it('registers in any environment without a password', async () => {
    const s = setupLogin('prd');
    s.backend.routes['/auth/register'] = () => ({ status: 201, data: ACCOUNT_REGISTERED_RESPONSE });
    await s.services.registerAccount({
      email: EMAIL,
      termsAccepted: true,
      roleCode: 1,
      departmentCode: '76',
      municipalityCode: '76001',
    });
    expect(s.backend.calls('/auth/register')[0]?.data).not.toHaveProperty('password');
  });
});

describe('sign out against the real contract', () => {
  it('renews an expired access token before POST /auth/logout and always clears locally', async () => {
    const s = await signedIn({ [INSTALLATION_API_KEY]: 'guardada' });
    s.clock.now += HOUR;
    const outcome = await s.services.signOut();
    if (outcome.kind === 'signed-out') {
      await outcome.revocation;
    }
    expect(s.backend.requests.map((request) => request.url)).toEqual([
      '/auth/refresh',
      '/auth/logout',
    ]);
    expect(s.backend.calls('/auth/logout')[0]?.headers.Authorization).toBe(
      'Bearer acceso-ficticio-2',
    );
    const left = [...s.storage.values.keys()].filter((key) => key !== INSTALLATION_API_KEY);
    expect(left).toEqual([]);
  });

  it('clears locally and skips /auth/logout when the renewal before it fails', async () => {
    const s = await signedIn({ [INSTALLATION_API_KEY]: 'guardada' });
    s.clock.now += HOUR;
    s.backend.routes['/auth/refresh'] = () => serverError('SESION_INVALIDA');
    const outcome = await s.services.signOut();
    if (outcome.kind === 'signed-out') {
      await outcome.revocation;
    }
    expect(s.backend.calls('/auth/logout')).toHaveLength(0);
    const left = [...s.storage.values.keys()].filter((key) => key !== INSTALLATION_API_KEY);
    expect(left).toEqual([]);
  });

  it('posts /auth/logout with Bearer and API key and no body', async () => {
    const s = await signedIn({ [INSTALLATION_API_KEY]: 'guardada' });
    const outcome = await s.services.signOut();
    if (outcome.kind === 'signed-out') {
      await outcome.revocation;
    }
    const logout = s.backend.calls('/auth/logout')[0];
    expect(logout?.headers).toMatchObject({
      Authorization: 'Bearer acceso-ficticio-1',
      'X-API-Key': 'guardada',
    });
    expect(logout?.data).toBeUndefined();
  });

  it.each<[string, Route]>([
    ['without network', () => ({ status: 0, data: null })],
    ['when the server answers ERROR_INTERNO', () => serverError('ERROR_INTERNO')],
    ['when the token was already rejected', () => serverError('TOKEN_INVALIDO')],
  ])('always clears the local session %s', async (_label, route) => {
    const s = await signedIn({ [INSTALLATION_API_KEY]: 'guardada' });
    s.backend.routes['/auth/logout'] = route;
    const outcome = await s.services.signOut();
    expect(outcome.kind).toBe('signed-out');
    if (outcome.kind === 'signed-out') {
      await expect(outcome.revocation).resolves.toBeUndefined();
    }
    const left = [...s.storage.values.keys()].filter((key) => key !== INSTALLATION_API_KEY);
    expect(left).toEqual([]);
  });
});
