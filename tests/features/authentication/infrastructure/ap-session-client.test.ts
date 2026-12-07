import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';

import { createHttpClient } from '../../../../src/core/network/http-client';
import { createApSessionClient } from '../../../../src/features/authentication/infrastructure/ap-session-client';

const scopeHash = 'a'.repeat(64);
const context = {
  subject: 'cuenta-prueba',
  siteId: 'sede-prueba',
  capabilities: ['ap:session:read'],
  scopeHash,
  compatibility: { sessionContractVersion: 1 },
};
const success = { error: false, code: 'OK', data: context };
const failure = (code: string) => ({ error: true, code, data: null });

const setup = (replies: readonly { status: number; data: unknown }[]) => {
  let token = 'token-prueba';
  let calls = 0;
  const authorization: unknown[] = [];
  const adapter: AxiosAdapter = async (config) => {
    expect(config.url).toBe('/ap/session');
    expect(config.headers.get('X-API-Key')).toBe('llave-prueba');
    authorization.push(config.headers.get('Authorization'));
    const reply = replies[calls++];
    if (!reply) throw new Error('Unexpected request');
    const response = { ...reply, statusText: '', headers: new AxiosHeaders(), config };
    if (reply.status >= 400)
      throw new AxiosError('HTTP error', undefined, config, undefined, response);
    return response;
  };
  const http = createHttpClient({
    baseUrl: 'https://example.invalid',
    getApiKey: async () => 'llave-prueba',
    getAccessToken: async () => token,
    adapter,
  });
  const refresh = jest.fn(async (): Promise<'refreshed' | 'rejected' | 'unavailable'> => {
    token = 'token-renovado';
    return 'refreshed';
  });
  return { load: createApSessionClient(http, refresh), refresh, authorization };
};

it('reads the scope and reports when it changed', async () => {
  const { load } = setup([
    { status: 200, data: success },
    { status: 200, data: success },
  ]);
  await expect(load()).resolves.toEqual({ kind: 'authorized', context });
  await expect(load('b'.repeat(64))).resolves.toEqual({ kind: 'scope-changed', context });
});

it('renews once and retries using the new token', async () => {
  const { load, refresh, authorization } = setup([
    { status: 401, data: failure('AUTH_REQUIRED') },
    { status: 200, data: success },
  ]);
  await expect(load(scopeHash)).resolves.toEqual({ kind: 'authorized', context });
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(authorization).toEqual(['Bearer token-prueba', 'Bearer token-renovado']);
});

it('stops after the first renewal if authentication is still required', async () => {
  const expired = { status: 401, data: failure('AUTH_REQUIRED') };
  const { load, refresh } = setup([expired, expired]);
  await expect(load()).resolves.toEqual({ kind: 'reauth-required' });
  expect(refresh).toHaveBeenCalledTimes(1);
});

it('keeps a temporary renewal failure distinct from rejection', async () => {
  const { load, refresh } = setup([{ status: 401, data: failure('AUTH_REQUIRED') }]);
  refresh.mockResolvedValueOnce('unavailable');
  await expect(load()).resolves.toEqual({ kind: 'unavailable' });
});

it.each([
  [403, failure('INSTALLATION_KEY_REVOKED'), 'installation-revoked'],
  [403, failure('FORBIDDEN'), 'forbidden'],
  [503, failure('SERVICE_UNAVAILABLE'), 'unavailable'],
  [
    200,
    { ...success, data: { ...context, compatibility: { sessionContractVersion: 2 } } },
    'invalid-response',
  ],
] as const)('maps status %i and result to %s without renewal', async (status, data, kind) => {
  const { load, refresh } = setup([{ status, data }]);
  await expect(load()).resolves.toEqual({ kind });
  expect(refresh).not.toHaveBeenCalled();
});
