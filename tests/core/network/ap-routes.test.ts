import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';

import { isConfigurationError, loadEnvironment } from '../../../src/core/config/environment';
import { createAuthenticatedHttpClient } from '../../../src/core/network/authenticated-http-client';

const HOST = 'https://api.example.com';
const raw = { EXPO_PUBLIC_APP_ENV: 'dev', EXPO_PUBLIC_API_HOST: `${HOST}/` };
const perService = loadEnvironment({ ...raw, EXPO_PUBLIC_AP_ROUTES: 'per-service' });

const build = (environment: ReturnType<typeof loadEnvironment>, rejectFirst = false) => {
  const requests: { url: string; params: unknown; headers: Record<string, unknown> }[] = [];
  const adapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
    requests.push({
      url: `${config.baseURL}${config.url}`,
      params: config.params,
      headers: config.headers.toJSON(),
    });
    const rejected = rejectFirst && requests.length === 1;
    const response = {
      status: rejected ? 401 : 200,
      data: rejected
        ? { code: 401, data: null, error: { codigo: 'TOKEN_INVALIDO', detalles: [] } }
        : {},
      statusText: '',
      headers: {},
      config,
    };
    if (rejected) throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, response);
    return response;
  };
  const client = createAuthenticatedHttpClient({
    baseUrl: environment.apiBaseUrl,
    resolveApRoute: environment.resolveApRoute,
    getApiKey: async () => 'key',
    getAccessToken: async () => 'token',
    refreshSession: async () => 'refreshed',
    onSessionRejected: () => undefined,
    adapter,
  });
  return { client, urls: () => requests.map((item) => item.url), requests };
};

describe('AP routes', () => {
  it.each([
    ['/ap/session', '/ap-atenciones/dev/v1/session'],
    ['/ap/visits/active', '/ap-atenciones/dev/v1/visits/active'],
    ['/ap/visits/v1/snapshot', '/ap-atenciones/dev/v1/visits/v1/snapshot'],
    ['/ap/sync/operations', '/ap-atenciones/dev/v1/sync/operations'],
    ['/ap/rule-sets/current', '/ap-reglas-clinicas/dev/v1/rule-sets/current'],
    ['/ap/rule-sets/ap-reglas-1', '/ap-reglas-clinicas/dev/v1/rule-sets/ap-reglas-1'],
    ['/ap/content-bundles/current', '/ap-contenidos/dev/v1/content-bundles/current'],
    ['/ap/content-items/c/versions/1.0.0', '/ap-contenidos/dev/v1/content-items/c/versions/1.0.0'],
    ['/auth/me', '/backend/dev/v1/auth/me'],
    ['/catalog/get-roles', '/backend/dev/v1/catalog/get-roles'],
  ])('sends %s to %s when each service has its own base', async (path, expected) => {
    const { client, urls, requests } = build(perService);
    await client.get(path, { params: { siteId: 'fvl-dev' } });
    expect(urls()).toEqual([HOST + expected]);
    expect(requests[0]?.params).toEqual({ siteId: 'fvl-dev' });
    expect(requests[0]?.headers['X-API-Key']).toBe('key');
    expect(requests[0]?.headers.Authorization).toBe('Bearer token');
  });

  it('keeps the resolved URL when it retries after renewing the session', async () => {
    const { client, urls } = build(perService, true);
    await client.post('/ap/sync/operations', '{}');
    const expected = `${HOST}/ap-atenciones/dev/v1/sync/operations`;
    expect(urls()).toEqual([expected, expected]);
  });

  it.each([undefined, '', 'unified'])('keeps the Login base with %p', async (style) => {
    const { client, urls } = build(loadEnvironment({ ...raw, EXPO_PUBLIC_AP_ROUTES: style }));
    await client.get('/ap/session');
    expect(urls()).toEqual([`${HOST}/backend/dev/v1/ap/session`]);
  });

  it('rejects an unknown style without showing its value', () => {
    let caught: unknown;
    try {
      loadEnvironment({ ...raw, EXPO_PUBLIC_AP_ROUTES: 'secreto' });
    } catch (error) {
      caught = error;
    }
    expect(isConfigurationError(caught)).toBe(true);
    expect(caught).toMatchObject({ variable: 'EXPO_PUBLIC_AP_ROUTES' });
    expect(String(caught)).not.toContain('secreto');
  });
});
