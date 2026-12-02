/**
 * Tests for the session endpoints repository against the real backend envelopes, with an
 * in-memory axios adapter.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createCredentialsAuthRepository } from '../../../../src/features/authentication/infrastructure/credentials-auth-repository';
import {
  FIXTURE_EMAIL,
  LOGOUT_RESPONSE,
  REFRESH_RESPONSE,
  SERVER_ERROR_CODES,
  serverError,
  sessionData,
  successEnvelope,
} from '../../../support/backend-fixtures';
import { createRecordingHttp, type Responder } from '../../../support/fakes';

const NOW = 1_000_000;

const build = (respond: Responder) => {
  const { http, requests } = createRecordingHttp(respond);
  return { repository: createCredentialsAuthRepository({ http, now: () => NOW }), requests };
};

const answering =
  (data: unknown, status = 200): Responder =>
  async () => ({ status, data });

const withSession = (patch: (data: Record<string, unknown>) => Record<string, unknown>) =>
  successEnvelope(patch(sessionData()));

describe('createCredentialsAuthRepository response parsing (refresh)', () => {
  it.each([
    ['no envelope', sessionData()],
    ['a non-zero success code', { ...REFRESH_RESPONSE, code: 200 }],
    ['an error that is not null', { ...REFRESH_RESPONSE, error: { codigo: 'X', detalles: [] } }],
    ['no message', { error: null, code: 0, data: sessionData() }],
    ['data that is not an object', successEnvelope('x')],
    ['no token_acceso', withSession(({ token_acceso: _omit, ...rest }) => rest)],
    ['no token_refresh', withSession(({ token_refresh: _omit, ...rest }) => rest)],
    ['a token_type that is not Bearer', withSession((data) => ({ ...data, token_type: 'MAC' }))],
    ['a text expires_in', withSession((data) => ({ ...data, expires_in: '900' }))],
    ['a zero expires_in', withSession((data) => ({ ...data, expires_in: 0 }))],
    [
      'an invalid refresh_expires_at',
      withSession((data) => ({ ...data, refresh_expires_at: 'mañana' })),
    ],
    ['no usuario', withSession(({ usuario: _omit, ...rest }) => rest)],
    [
      'a usuario without uuid',
      withSession((data) => ({ ...data, usuario: { email: FIXTURE_EMAIL, estado: 'A' } })),
    ],
    [
      'an unknown estado',
      withSession((data) => ({
        ...data,
        usuario: { uuid: 'u', email: FIXTURE_EMAIL, estado: 'Z' },
      })),
    ],
  ])('rejects a response with %s as invalid-response', async (_label, data) => {
    const { repository } = build(answering(data));
    await expect(repository.refresh('refresh-ficticio-1')).rejects.toMatchObject({
      code: 'invalid-response',
    });
  });

  it('accepts token_type in any letter case', async () => {
    const { repository } = build(
      answering(withSession((data) => ({ ...data, token_type: 'bearer' }))),
    );
    await expect(repository.refresh('refresh-ficticio-1')).resolves.toBeTruthy();
  });

  it.each(SERVER_ERROR_CODES)('maps the %s error envelope keeping its codigo', async (codigo) => {
    const { repository } = build(async () => serverError(codigo));
    await expect(repository.refresh('refresh-ficticio-1')).rejects.toMatchObject({
      serverCode: codigo,
    });
  });

  it('maps a request without response to network', async () => {
    const { repository } = build(async () => ({ status: 0, data: null }));
    await expect(repository.refresh('refresh-ficticio-1')).rejects.toMatchObject({
      code: 'network',
    });
  });
});

describe('createCredentialsAuthRepository.refresh', () => {
  it('posts the refresh token and returns the rotated pair', async () => {
    const { repository, requests } = build(answering(REFRESH_RESPONSE));
    expect(await repository.refresh('refresh-ficticio-1')).toEqual({
      accessToken: 'acceso-ficticio-2',
      refreshToken: 'refresh-ficticio-2',
      expiresAt: NOW + 900_000,
    });
    expect(requests[0]).toMatchObject({
      url: '/auth/refresh',
      method: 'post',
      data: { refresh_token: 'refresh-ficticio-1' },
    });
  });

  it('maps SESION_INVALIDA to unauthorized with its codigo', async () => {
    const { repository } = build(async () => serverError('SESION_INVALIDA'));
    await expect(repository.refresh('muerto')).rejects.toMatchObject({
      code: 'unauthorized',
      serverCode: 'SESION_INVALIDA',
    });
  });

  it('rejects a refresh response with an invalid shape', async () => {
    const { repository } = build(answering(successEnvelope({ token_acceso: 'a' })));
    await expect(repository.refresh('r')).rejects.toMatchObject({ code: 'invalid-response' });
  });
});

describe('createCredentialsAuthRepository.revoke', () => {
  it('posts to /auth/logout without body and with the Bearer token', async () => {
    const { repository, requests } = build(answering(LOGOUT_RESPONSE));
    await repository.revoke('acceso-ficticio-1');
    expect(requests[0]).toMatchObject({ url: '/auth/logout', method: 'post' });
    expect(requests[0]?.data).toBeUndefined();
    expect(requests[0]?.headers.Authorization).toBe('Bearer acceso-ficticio-1');
  });

  it.each([
    ['without network', async () => ({ status: 0, data: null })],
    ['with a rejected token', async () => serverError('TOKEN_INVALIDO')],
  ] as const)('reports a failed revocation %s as an AppError', async (_label, respond) => {
    const { repository } = build(respond);
    await expect(repository.revoke('acceso')).rejects.toHaveProperty('code');
  });
});
