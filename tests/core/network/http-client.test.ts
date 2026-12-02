/**
 * Tests for the HTTP client factory: base URL, headers added by the request
 * interceptor and timeout.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createHttpClient } from '../../../src/core/network/http-client';
import { serverError, type ServerErrorCode } from '../../support/backend-fixtures';
import { createRecordingAdapter, type Responder } from '../../support/fakes';

const buildClient = (apiKey: string | null, accessToken: string | null) => {
  const client = createHttpClient({
    baseUrl: 'https://api.example.com/backend/dev/v1',
    getApiKey: async () => apiKey,
    getAccessToken: async () => accessToken,
  });
  const recording = createRecordingAdapter(async () => ({ status: 200, data: { ok: true } }));
  client.defaults.adapter = recording.adapter;
  return { client, requests: recording.requests };
};

describe('createHttpClient', () => {
  it('uses the base URL, JSON accept header and a 15 s timeout', async () => {
    const { client, requests } = buildClient(null, null);
    await client.get('/auth/me');
    expect(client.defaults.baseURL).toBe('https://api.example.com/backend/dev/v1');
    expect(client.defaults.timeout).toBe(15_000);
    expect(requests[0]?.headers.Accept).toBe('application/json');
  });

  it('adds X-API-Key and Bearer when both exist', async () => {
    const { client, requests } = buildClient('installation-key', 'token-1');
    await client.get('/x');
    expect(requests[0]?.headers['X-API-Key']).toBe('installation-key');
    expect(requests[0]?.headers.Authorization).toBe('Bearer token-1');
  });

  it('omits both headers when there is no key and no token', async () => {
    const { client, requests } = buildClient(null, null);
    await client.get('/x');
    expect(requests[0]?.headers).not.toHaveProperty('X-API-Key');
    expect(requests[0]?.headers).not.toHaveProperty('Authorization');
  });

  it('reads the token on every request, not once at creation', async () => {
    let token = 'first';
    const client = createHttpClient({
      baseUrl: '',
      getApiKey: async () => null,
      getAccessToken: async () => token,
    });
    const { adapter, requests } = createRecordingAdapter(async () => ({ status: 200, data: null }));
    client.defaults.adapter = adapter;
    await client.get('/a');
    token = 'second';
    await client.get('/b');
    expect(requests.map((request) => request.headers.Authorization)).toEqual([
      'Bearer first',
      'Bearer second',
    ]);
  });
});

describe('createHttpClient when the server rejects the API key', () => {
  const withRenewal = (respond: Responder, renew: () => Promise<unknown>) => {
    let apiKey = 'old-key';
    const renewApiKey = jest.fn(async () => {
      await renew();
      apiKey = 'new-key';
    });
    const client = createHttpClient({
      baseUrl: '',
      getApiKey: async () => apiKey,
      getAccessToken: async () => null,
      renewApiKey,
    });
    const recording = createRecordingAdapter(respond);
    client.defaults.adapter = recording.adapter;
    return { client, requests: recording.requests, renewApiKey };
  };

  // Rechaza la llave vieja y acepta la nueva.
  const acceptingNewKey =
    (codigo: ServerErrorCode): Responder =>
    async (request) =>
      request.headers['X-API-Key'] === 'new-key'
        ? { status: 200, data: { ok: true } }
        : serverError(codigo);

  it.each<ServerErrorCode>(['API_KEY_REQUERIDA', 'API_KEY_INVALIDA', 'API_KEY_REVOCADA'])(
    'on %s registers a new key once and retries the original request once',
    async (codigo) => {
      const s = withRenewal(acceptingNewKey(codigo), async () => undefined);
      await expect(s.client.post('/auth/login', { email: 'a@b.co' })).resolves.toMatchObject({
        status: 200,
      });
      expect(s.renewApiKey).toHaveBeenCalledTimes(1);
      expect(s.requests.map((request) => request.headers['X-API-Key'])).toEqual([
        'old-key',
        'new-key',
      ]);
      expect(s.requests[1]).toMatchObject({ url: '/auth/login', data: { email: 'a@b.co' } });
    },
  );

  it('fails without more retries when the retried request is rejected again', async () => {
    const s = withRenewal(
      async () => serverError('API_KEY_INVALIDA'),
      async () => undefined,
    );
    await expect(s.client.get('/auth/x')).rejects.toMatchObject({ response: { status: 401 } });
    expect(s.renewApiKey).toHaveBeenCalledTimes(1);
    expect(s.requests).toHaveLength(2);
  });

  it('fails with the original rejection when registering a new key fails', async () => {
    const s = withRenewal(acceptingNewKey('API_KEY_REVOCADA'), async () => {
      throw new Error('no network');
    });
    await expect(s.client.get('/auth/x')).rejects.toMatchObject({ response: { status: 401 } });
    expect(s.requests).toHaveLength(1);
  });

  it.each<ServerErrorCode>(['API_KEY_SIN_PERMISO', 'ERROR_INTERNO', 'TOKEN_INVALIDO'])(
    'does not renew the key on %s',
    async (codigo) => {
      const s = withRenewal(
        async () => serverError(codigo),
        async () => undefined,
      );
      await expect(s.client.get('/auth/x')).rejects.toBeTruthy();
      expect(s.renewApiKey).not.toHaveBeenCalled();
      expect(s.requests).toHaveLength(1);
    },
  );

  it('propagates the rejection as is when it cannot renew the key', async () => {
    const client = createHttpClient({
      baseUrl: '',
      getApiKey: async () => 'old-key',
      getAccessToken: async () => null,
    });
    const recording = createRecordingAdapter(async () => serverError('API_KEY_INVALIDA'));
    client.defaults.adapter = recording.adapter;
    await expect(client.get('/x')).rejects.toMatchObject({ response: { status: 401 } });
    expect(recording.requests).toHaveLength(1);
  });
});
