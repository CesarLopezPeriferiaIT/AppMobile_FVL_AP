/**
 * Tests for the authenticated client with the in-memory adapter: headers,
 * single-flight refresh on 401, retry with the new token, rejected and
 * unavailable refreshes, and no refresh loops.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  createAuthenticatedHttpClient,
  type SessionRefreshResult,
} from '../../../src/core/network/authenticated-http-client';
import { serverError, type ServerErrorCode } from '../../support/backend-fixtures';
import { createRecordingAdapter, type Responder } from '../../support/fakes';

// El servidor acepta solo el token vigente; cualquier otro recibe TOKEN_INVALIDO.
const acceptingOnly =
  (validToken: () => string): Responder =>
  async (request) =>
    request.headers.Authorization === `Bearer ${validToken()}`
      ? { status: 200, data: { ok: true } }
      : serverError('TOKEN_INVALIDO');

const setup = (options: {
  readonly respond?: Responder;
  readonly refresh?: () => Promise<SessionRefreshResult>;
}) => {
  let accessToken = 'old';
  const refreshSession = jest.fn(
    options.refresh ??
      (async (): Promise<SessionRefreshResult> => {
        accessToken = 'new';
        return 'refreshed';
      }),
  );
  const onSessionRejected = jest.fn();
  const onSessionRefreshed = jest.fn();
  const client = createAuthenticatedHttpClient({
    baseUrl: 'https://api.example.com/backend/dev/v1',
    getApiKey: async () => 'installation-key',
    getAccessToken: async () => accessToken,
    refreshSession,
    onSessionRejected,
    onSessionRefreshed,
  });
  const recording = createRecordingAdapter(options.respond ?? acceptingOnly(() => 'new'));
  client.defaults.adapter = recording.adapter;
  return {
    client,
    requests: recording.requests,
    refreshSession,
    onSessionRejected,
    onSessionRefreshed,
  };
};

describe('createAuthenticatedHttpClient', () => {
  it('sends Bearer and X-API-Key without refreshing when the token works', async () => {
    const s = setup({ respond: acceptingOnly(() => 'old') });
    await expect(s.client.get('/patients')).resolves.toMatchObject({ data: { ok: true } });
    expect(s.requests[0]?.headers).toMatchObject({
      Authorization: 'Bearer old',
      'X-API-Key': 'installation-key',
    });
    expect(s.refreshSession).not.toHaveBeenCalled();
  });

  it('refreshes once on TOKEN_INVALIDO and retries the original request with the new token', async () => {
    const s = setup({});
    await expect(s.client.post('/visits', { id: 1 })).resolves.toMatchObject({ status: 200 });
    expect(s.refreshSession).toHaveBeenCalledTimes(1);
    expect(s.onSessionRefreshed).toHaveBeenCalledTimes(1);
    expect(s.requests.map((request) => request.headers.Authorization)).toEqual([
      'Bearer old',
      'Bearer new',
    ]);
    expect(s.requests[1]).toMatchObject({ url: '/visits', method: 'post', data: { id: 1 } });
  });

  it('shares one refresh between concurrent requests whose token is rejected', async () => {
    let accessToken = 'old';
    let finish: () => void = () => undefined;
    const refreshSession = jest.fn(
      () =>
        new Promise<SessionRefreshResult>((resolve) => {
          finish = () => {
            accessToken = 'new';
            resolve('refreshed');
          };
        }),
    );
    const client = createAuthenticatedHttpClient({
      baseUrl: '',
      getApiKey: async () => null,
      getAccessToken: async () => accessToken,
      refreshSession,
      onSessionRejected: jest.fn(),
    });
    const recording = createRecordingAdapter(acceptingOnly(() => 'new'));
    client.defaults.adapter = recording.adapter;

    const pending = Promise.all([client.get('/a'), client.get('/b'), client.get('/c')]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    finish();

    await expect(pending).resolves.toHaveLength(3);
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(recording.requests.filter((r) => r.headers.Authorization === 'Bearer new')).toHaveLength(
      3,
    );
  });

  it('reports a rejected refresh and fails the request without retrying', async () => {
    const s = setup({ refresh: async () => 'rejected' });
    await expect(s.client.get('/x')).rejects.toMatchObject({ response: { status: 401 } });
    expect(s.onSessionRejected).toHaveBeenCalledTimes(1);
    expect(s.onSessionRefreshed).not.toHaveBeenCalled();
    expect(s.requests).toHaveLength(1);
  });

  it('does nothing when the refresh is unavailable for lack of network', async () => {
    const s = setup({ refresh: async () => 'unavailable' });
    await expect(s.client.get('/x')).rejects.toMatchObject({ response: { status: 401 } });
    expect(s.onSessionRejected).not.toHaveBeenCalled();
    expect(s.onSessionRefreshed).not.toHaveBeenCalled();
  });

  it('does not refresh on a network error', async () => {
    const s = setup({ respond: async () => ({ status: 0, data: null }) });
    await expect(s.client.get('/x')).rejects.toMatchObject({ code: 'ERR_NETWORK' });
    expect(s.refreshSession).not.toHaveBeenCalled();
  });

  it('refreshes on TOKEN_REQUERIDO too', async () => {
    let first = true;
    const s = setup({
      respond: async () => {
        if (first) {
          first = false;
          return serverError('TOKEN_REQUERIDO');
        }
        return { status: 200, data: { ok: true } };
      },
    });
    await expect(s.client.get('/x')).resolves.toMatchObject({ status: 200 });
    expect(s.refreshSession).toHaveBeenCalledTimes(1);
  });

  it.each<ServerErrorCode>([
    'API_KEY_REQUERIDA',
    'API_KEY_INVALIDA',
    'API_KEY_REVOCADA',
    'CREDENCIALES_INVALIDAS',
    'SESION_INVALIDA',
    'API_KEY_SIN_PERMISO',
    'ERROR_INTERNO',
    'RATE_LIMIT_EXCEDIDO',
  ])('never refreshes on %s', async (codigo) => {
    const s = setup({ respond: async () => serverError(codigo) });
    await expect(s.client.get('/x')).rejects.toBeTruthy();
    expect(s.refreshSession).not.toHaveBeenCalled();
    expect(s.requests).toHaveLength(1);
  });

  it.each([401, 403, 404, 500])(
    'does not refresh on a bare %i without a valid envelope',
    async (status) => {
      const s = setup({ respond: async () => ({ status, data: null }) });
      await expect(s.client.get('/x')).rejects.toMatchObject({ response: { status } });
      expect(s.refreshSession).not.toHaveBeenCalled();
    },
  );

  it('refreshes only once when the retried request is also rejected', async () => {
    const s = setup({ respond: async () => serverError('TOKEN_INVALIDO') });
    await expect(s.client.get('/x')).rejects.toMatchObject({ response: { status: 401 } });
    expect(s.refreshSession).toHaveBeenCalledTimes(1);
    expect(s.requests).toHaveLength(2);
  });
});
