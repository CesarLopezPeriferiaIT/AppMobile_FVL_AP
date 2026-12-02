/**
 * Tests for the temporary HTTP log: gating, line format, events and no sensitive data.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';

import { createAuthenticatedHttpClient } from '../../../src/core/network/authenticated-http-client';
import { createHttpClient } from '../../../src/core/network/http-client';
import { createHttpLog, isHttpLogEnabled } from '../../../src/core/network/http-log';
import {
  FIXTURE_EMAIL,
  LOGIN_CODE_RESPONSE,
  serverError,
  successEnvelope,
} from '../../support/backend-fixtures';
import { createRecordingAdapter, type Responder } from '../../support/fakes';

const BASE_URL = 'http://localhost:3000/backend/dev/v1';
const API_KEY = 'api-key-secreta-1';
const ACCESS_TOKEN = 'acceso-secreto-1';
const PASSWORD = 'ClaveSecreta2026';
const CODE = '654321';

const SENSITIVE = [
  API_KEY,
  ACCESS_TOKEN,
  PASSWORD,
  CODE,
  FIXTURE_EMAIL,
  'acceso-ficticio-1',
  'refresh-ficticio-1',
  'X-API-Key',
  'Authorization',
  'Bearer',
];

const LINE = /^\[HTTP\] \d{2}:\d{2}:\d{2} /;

const enabledLog = () => {
  const lines: string[] = [];
  let clock = 0;
  const httpLog = createHttpLog({
    enabled: true,
    write: (line) => lines.push(line),
    now: () => {
      clock += 25;
      return clock;
    },
  });
  return { lines, httpLog };
};

const client = (respond: Responder, httpLog = enabledLog().httpLog) =>
  createHttpClient({
    baseUrl: BASE_URL,
    getApiKey: async () => API_KEY,
    getAccessToken: async () => ACCESS_TOKEN,
    adapter: createRecordingAdapter(respond).adapter,
    httpLog,
  });

const login = (http: ReturnType<typeof client>) =>
  http.post('/auth/login', { email: FIXTURE_EMAIL, password: PASSWORD, codigo: CODE });

describe('isHttpLogEnabled', () => {
  it.each([
    [{ EXPO_PUBLIC_APP_ENV: 'dev', EXPO_PUBLIC_HTTP_LOG: 'true' }, true],
    [{ EXPO_PUBLIC_APP_ENV: 'dev' }, false],
    [{ EXPO_PUBLIC_APP_ENV: 'dev', EXPO_PUBLIC_HTTP_LOG: '1' }, false],
    [{ EXPO_PUBLIC_APP_ENV: 'qas', EXPO_PUBLIC_HTTP_LOG: 'true' }, false],
    [{ EXPO_PUBLIC_APP_ENV: 'prd', EXPO_PUBLIC_HTTP_LOG: 'true' }, false],
    [{}, false],
  ])('with %j is %s', (environment, expected) => {
    expect(isHttpLogEnabled(environment)).toBe(expected);
  });
});

describe('HTTP log', () => {
  let consoleLog: jest.SpyInstance;

  beforeEach(() => {
    consoleLog = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleLog.mockRestore();
  });

  const consoleClient = (environment: Parameters<typeof isHttpLogEnabled>[0]) =>
    client(
      async () => ({ status: 200, data: LOGIN_CODE_RESPONSE }),
      createHttpLog({ enabled: isHttpLogEnabled(environment) }),
    );

  it.each([
    ['without the variable', { EXPO_PUBLIC_APP_ENV: 'dev' }],
    ['outside dev', { EXPO_PUBLIC_APP_ENV: 'qas', EXPO_PUBLIC_HTTP_LOG: 'true' }],
  ])('prints nothing %s', async (_label, environment) => {
    await login(consoleClient(environment));
    expect(consoleLog).not.toHaveBeenCalled();
  });

  it('prints nothing by default, without the variables in the build', async () => {
    const http = createHttpClient({
      baseUrl: BASE_URL,
      getApiKey: async () => API_KEY,
      getAccessToken: async () => ACCESS_TOKEN,
      adapter: createRecordingAdapter(async () => ({ status: 200, data: LOGIN_CODE_RESPONSE }))
        .adapter,
    });
    await login(http);
    expect(consoleLog).not.toHaveBeenCalled();
  });

  it('prints one console line per request in dev with the variable', async () => {
    await login(consoleClient({ EXPO_PUBLIC_APP_ENV: 'dev', EXPO_PUBLIC_HTTP_LOG: 'true' }));
    expect(consoleLog).toHaveBeenCalledTimes(1);
    expect(consoleLog.mock.calls[0]?.[0]).toMatch(
      /^\[HTTP\] \d{2}:\d{2}:\d{2} POST \/backend\/dev\/v1\/auth\/login -> 200 \d+ms$/,
    );
  });

  it('writes method, path without host, status and duration', async () => {
    const { lines, httpLog } = enabledLog();
    await login(client(async () => ({ status: 200, data: LOGIN_CODE_RESPONSE }), httpLog));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(LINE);
    expect(lines[0]?.slice(16)).toBe('POST /backend/dev/v1/auth/login -> 200 25ms');
  });

  it('adds the codigo of the error envelope', async () => {
    const { lines, httpLog } = enabledLog();
    await expect(
      login(client(async () => serverError('CREDENCIALES_INVALIDAS'), httpLog)),
    ).rejects.toBeTruthy();
    expect(lines[0]?.slice(16)).toBe(
      'POST /backend/dev/v1/auth/login -> 401 25ms codigo=CREDENCIALES_INVALIDAS',
    );
  });

  it('writes NETWORK_ERROR when the server never answers', async () => {
    const { lines, httpLog } = enabledLog();
    await expect(
      client(async () => ({ status: 0, data: null }), httpLog).get('/catalog/get-roles'),
    ).rejects.toBeTruthy();
    expect(lines[0]?.slice(16)).toBe('GET /backend/dev/v1/catalog/get-roles -> NETWORK_ERROR');
  });

  it('drops the query string from the path', async () => {
    const { lines, httpLog } = enabledLog();
    await client(
      async () => ({ status: 200, data: successEnvelope({ municipios: [] }) }),
      httpLog,
    ).get('/catalog/get-municipalities?department=76');
    expect(lines[0]?.slice(16)).toBe('GET /backend/dev/v1/catalog/get-municipalities -> 200 25ms');
  });

  it('logs the API key renewal and the retry', async () => {
    const { lines, httpLog } = enabledLog();
    let key = 'revocada';
    const http = createHttpClient({
      baseUrl: BASE_URL,
      getApiKey: async () => key,
      getAccessToken: async () => null,
      renewApiKey: async () => {
        key = API_KEY;
      },
      adapter: createRecordingAdapter(async (request) =>
        request.headers['X-API-Key'] === API_KEY
          ? { status: 200, data: LOGIN_CODE_RESPONSE }
          : serverError('API_KEY_INVALIDA'),
      ).adapter,
      httpLog,
    });
    await login(http);
    expect(lines.map((line) => line.slice(16))).toEqual([
      'POST /backend/dev/v1/auth/login -> 401 25ms codigo=API_KEY_INVALIDA',
      'api-key-renewal',
      'retry-after-401 POST /backend/dev/v1/auth/login',
      'POST /backend/dev/v1/auth/login -> 200 25ms',
    ]);
  });

  it('logs the token refresh once and each retry after 401', async () => {
    const { lines, httpLog } = enabledLog();
    let token = 'vencido';
    const http = createAuthenticatedHttpClient({
      baseUrl: BASE_URL,
      getApiKey: async () => API_KEY,
      getAccessToken: async () => token,
      refreshSession: async () => {
        token = ACCESS_TOKEN;
        return 'refreshed';
      },
      onSessionRejected: () => undefined,
      adapter: createRecordingAdapter(async (request) =>
        request.headers.Authorization === `Bearer ${ACCESS_TOKEN}`
          ? { status: 200, data: successEnvelope({}) }
          : serverError('TOKEN_INVALIDO'),
      ).adapter,
      httpLog,
    });
    await Promise.all([http.get('/auth/me'), http.get('/auth/me')]);
    const events = lines.map((line) => line.slice(16));
    expect(events.filter((line) => line === 'token-refresh')).toHaveLength(1);
    expect(
      events.filter((line) => line === 'retry-after-401 GET /backend/dev/v1/auth/me'),
    ).toHaveLength(2);
    expect(events.filter((line) => line.endsWith('codigo=TOKEN_INVALIDO'))).toHaveLength(2);
  });

  it('never prints bodies, headers, tokens, API key, password, codes or the email', async () => {
    const { lines, httpLog } = enabledLog();
    const respond: Responder = async (request) =>
      request.url === '/auth/login'
        ? { status: 200, data: LOGIN_CODE_RESPONSE }
        : serverError('VALIDACION_FALLIDA');
    const http = client(respond, httpLog);
    await login(http);
    await http
      .post('/auth/confirm-email', { email: FIXTURE_EMAIL, codigo: CODE })
      .catch(() => undefined);
    await http
      .post('/auth/refresh', { refresh_token: 'refresh-ficticio-1' })
      .catch(() => undefined);
    expect(lines.length).toBeGreaterThan(0);
    const printed = lines.join('\n');
    SENSITIVE.forEach((value) => expect(printed).not.toContain(value));
    expect(printed).not.toMatch(/@/);
  });
});

describe('createHttpLog lines without a full request config', () => {
  const lines: string[] = [];
  const httpLog = createHttpLog({ enabled: true, write: (line) => lines.push(line), now: () => 0 });
  const config = (url: string, method?: string): InternalAxiosRequestConfig => ({
    url,
    method,
    headers: new AxiosHeaders(),
  });

  beforeEach(() => {
    lines.length = 0;
  });

  it('writes the path of an absolute URL without host nor query and no duration if not started', () => {
    httpLog.finished({
      status: 200,
      data: null,
      statusText: '',
      headers: {},
      config: config('http://localhost:3000/backend/dev/v1/auth/me?x=1'),
    });
    expect(lines[0]?.slice(16)).toBe('GET /backend/dev/v1/auth/me -> 200');
  });

  it('writes / for an absolute URL without path', () => {
    httpLog.event('retry-after-401', config('http://localhost:3000', 'post'));
    expect(lines[0]?.slice(16)).toBe('retry-after-401 POST /');
  });

  it('writes an error response without codigo and without config', () => {
    httpLog.failed(
      new AxiosError('Bad gateway', 'ERR_BAD_RESPONSE', undefined, undefined, {
        status: 502,
        data: '<html>',
        statusText: '',
        headers: {},
        config: config(''),
      }),
    );
    expect(lines[0]?.slice(16)).toBe('GET / -> 502');
  });
});
