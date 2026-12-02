/**
 * Tests for registering the installation: request without X-API-Key, stored
 * key reused, a single registration for concurrent callers, renewal and the
 * validation of the response envelope.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createHttpClient } from '../../../src/core/network/http-client';
import { createInstallationKeyStore } from '../../../src/core/security/installation-key-store';
import { createInstallationKeys } from '../../../src/core/security/installation-registration';
import { REGISTER_RESPONSE, serverError, successEnvelope } from '../../support/backend-fixtures';
import {
  createFakeSecureStorage,
  createRecordingAdapter,
  INSTALLATION_API_KEY,
  type Responder,
} from '../../support/fakes';

const setup = (respond: Responder, storedKey: string | null = null) => {
  const storage = createFakeSecureStorage(storedKey ? { [INSTALLATION_API_KEY]: storedKey } : {});
  const http = createHttpClient({
    baseUrl: 'https://api.example.com/backend/dev/v1',
    getApiKey: async () => null,
    getAccessToken: async () => null,
  });
  const recording = createRecordingAdapter(respond);
  http.defaults.adapter = recording.adapter;
  const keys = createInstallationKeys({
    http,
    store: createInstallationKeyStore(storage),
    appName: 'FVL',
  });
  return { keys, storage, requests: recording.requests };
};

const registering: Responder = async () => ({ status: 201, data: REGISTER_RESPONSE });

describe('createInstallationKeys', () => {
  it('registers without X-API-Key, with the app name and mobile type, and stores the key', async () => {
    const s = setup(registering);
    expect(await s.keys.ensure()).toBe('api-key-ficticia-1');
    expect(s.requests).toHaveLength(1);
    expect(s.requests[0]).toMatchObject({
      url: '/installations/register',
      method: 'post',
      data: { nombre: 'FVL', tipo_cliente: 'mobile' },
    });
    expect(s.requests[0]?.headers['X-API-Key']).toBeUndefined();
    expect(s.storage.values.get(INSTALLATION_API_KEY)).toBe('api-key-ficticia-1');
  });

  it('reuses the stored key without calling the server', async () => {
    const s = setup(registering, 'guardada');
    expect(await s.keys.ensure()).toBe('guardada');
    expect(s.requests).toHaveLength(0);
  });

  it('registers once for concurrent callers', async () => {
    const s = setup(registering);
    await Promise.all([s.keys.ensure(), s.keys.ensure(), s.keys.renew()]);
    expect(s.requests).toHaveLength(1);
  });

  it('renews by erasing the stored key and registering a new one', async () => {
    const s = setup(registering, 'revocada');
    expect(await s.keys.renew()).toBe('api-key-ficticia-1');
    expect(s.storage.values.get(INSTALLATION_API_KEY)).toBe('api-key-ficticia-1');
    expect(s.requests).toHaveLength(1);
  });

  it('fails with network and stores nothing without connection', async () => {
    const s = setup(async () => ({ status: 0, data: null }));
    await expect(s.keys.ensure()).rejects.toMatchObject({ code: 'network' });
    expect(s.storage.values.size).toBe(0);
  });

  it('maps a server error by its codigo', async () => {
    const s = setup(async () => serverError('ERROR_INTERNO'));
    await expect(s.keys.ensure()).rejects.toMatchObject({
      code: 'unknown',
      serverCode: 'ERROR_INTERNO',
    });
  });

  it.each([
    ['no api_key', successEnvelope({})],
    ['an empty api_key', successEnvelope({ api_key: '' })],
    ['data that is not an object', successEnvelope('x')],
    [
      'an error envelope with 201',
      { message: 'x', error: { codigo: 'X', detalles: [] }, code: 201, data: null },
    ],
    ['no envelope', { api_key: 'k' }],
  ])('rejects a response with %s as invalid-response', async (_label, data) => {
    const s = setup(async () => ({ status: 201, data }));
    await expect(s.keys.ensure()).rejects.toMatchObject({ code: 'invalid-response' });
    expect(s.storage.values.size).toBe(0);
  });
});
