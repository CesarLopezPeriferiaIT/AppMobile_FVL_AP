/**
 * Tests for the email code repository against the real backend contract, including the
 * registered email probe.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import * as Crypto from 'expo-crypto';

import { createHttpClient } from '../../../../src/core/network/http-client';
import { createHttpLog } from '../../../../src/core/network/http-log';
import {
  createHttpEmailCodeRepository,
  randomProbeCode,
} from '../../../../src/features/authentication/infrastructure/http-email-code-repository';
import {
  FIXTURE_EMAIL,
  LOGIN_CODE_RESPONSE,
  REQUEST_CODE_RESPONSE,
  serverError,
  successEnvelope,
  type ServerErrorCode,
} from '../../../support/backend-fixtures';
import {
  createRecordingAdapter,
  createRecordingHttp,
  type Responder,
} from '../../../support/fakes';

jest.mock('expo-crypto', () => ({
  getRandomBytesAsync: jest.fn(async (count: number) => new Uint8Array(count)),
}));

const NOW = 1_000_000;

const PROBE = '004217';

const build = (respond: Responder) => {
  const { http, requests } = createRecordingHttp(respond);
  return {
    codes: createHttpEmailCodeRepository({ http, now: () => NOW, probeCode: async () => PROBE }),
    requests,
  };
};

type Reply = Awaited<ReturnType<Responder>>;

const probing =
  (probe: Reply, login: Reply = { status: 200, data: REQUEST_CODE_RESPONSE }): Responder =>
  async (request) =>
    request.url === '/auth/login' ? login : probe;

const answering =
  (data: unknown, status = 200): Responder =>
  async () => ({ status, data });

describe('createHttpEmailCodeRepository.requestCode', () => {
  it('posts only the email to /auth/login', async () => {
    const { codes, requests } = build(answering(REQUEST_CODE_RESPONSE));
    await codes.requestCode(FIXTURE_EMAIL);
    expect(requests[0]).toMatchObject({
      url: '/auth/login',
      method: 'post',
      data: { email: FIXTURE_EMAIL },
    });
  });

  it.each([
    ['without correo_enviado', successEnvelope({})],
    ['with correo_enviado false', successEnvelope({ correo_enviado: false })],
    ['without envelope', { correo_enviado: true }],
  ])('rejects a response %s as invalid-response', async (_label, data) => {
    const { codes } = build(answering(data));
    await expect(codes.requestCode(FIXTURE_EMAIL)).rejects.toMatchObject({
      code: 'invalid-response',
    });
  });

  it.each<[ServerErrorCode, string]>([
    ['CUENTA_POR_CONFIRMAR', 'account-pending'],
    ['CUENTA_INACTIVA', 'account-inactive'],
    ['CUENTA_DESACTIVADA', 'account-disabled'],
    ['RATE_LIMIT_EXCEDIDO', 'rate-limited'],
  ])('maps %s keeping its codigo', async (codigo, code) => {
    const { codes } = build(async () => serverError(codigo));
    await expect(codes.requestCode(FIXTURE_EMAIL)).rejects.toMatchObject({
      code,
      serverCode: codigo,
    });
  });
});

describe('createHttpEmailCodeRepository.verifyCode', () => {
  it('posts email and the code as text keeping a leading zero, and returns the session', async () => {
    const { codes, requests } = build(answering(LOGIN_CODE_RESPONSE));
    expect(await codes.verifyCode(FIXTURE_EMAIL, '012345')).toEqual({
      tokens: {
        accessToken: 'acceso-ficticio-1',
        refreshToken: 'refresh-ficticio-1',
        expiresAt: NOW + 900_000,
      },
      user: expect.objectContaining({ email: FIXTURE_EMAIL, accountStatus: 'A' }),
      isNewAccount: false,
    });
    expect(requests[0]).toMatchObject({
      url: '/auth/login/code',
      method: 'post',
      data: { email: FIXTURE_EMAIL, codigo: '012345' },
    });
  });

  it.each<[ServerErrorCode, string]>([
    ['CODIGO_ACCESO_INVALIDO', 'unauthorized'],
    ['CODIGO_ACCESO_VENCIDO', 'unauthorized'],
    ['CODIGO_ACCESO_INVALIDADO', 'rate-limited'],
    ['CODIGO_ACCESO_NO_EXISTE', 'unauthorized'],
    ['CUENTA_POR_CONFIRMAR', 'account-pending'],
    ['CUENTA_DESACTIVADA', 'account-disabled'],
    ['RATE_LIMIT_EXCEDIDO', 'rate-limited'],
  ])('maps %s keeping its codigo', async (codigo, code) => {
    const { codes } = build(async () => serverError(codigo));
    await expect(codes.verifyCode(FIXTURE_EMAIL, '123456')).rejects.toMatchObject({
      code,
      serverCode: codigo,
    });
  });

  it('rejects a session without tokens as invalid-response', async () => {
    const { codes } = build(answering(successEnvelope({ correo_enviado: true })));
    await expect(codes.verifyCode(FIXTURE_EMAIL, '123456')).rejects.toMatchObject({
      code: 'invalid-response',
    });
  });

  it('maps an unreachable server to network', async () => {
    const { codes } = build(async () => ({ status: 0, data: null }));
    await expect(codes.verifyCode(FIXTURE_EMAIL, '123456')).rejects.toMatchObject({
      code: 'network',
    });
  });
});

describe('createHttpEmailCodeRepository.startSignIn', () => {
  it('requests the code and probes it once; CODIGO_ACCESO_INVALIDO means registered', async () => {
    const { codes, requests } = build(probing(serverError('CODIGO_ACCESO_INVALIDO')));
    expect(await codes.startSignIn(FIXTURE_EMAIL)).toEqual({ kind: 'code-sent' });
    expect(requests.map((request) => [request.url, request.data])).toEqual([
      ['/auth/login', { email: FIXTURE_EMAIL }],
      ['/auth/login/code', { email: FIXTURE_EMAIL, codigo: PROBE }],
    ]);
  });

  it('rejects with CODIGO_ACCESO_NO_EXISTE when the email is not registered', async () => {
    const { codes } = build(probing(serverError('CODIGO_ACCESO_NO_EXISTE')));
    await expect(codes.startSignIn(FIXTURE_EMAIL)).rejects.toMatchObject({
      serverCode: 'CODIGO_ACCESO_NO_EXISTE',
    });
  });

  it.each<ServerErrorCode>([
    'RATE_LIMIT_EXCEDIDO',
    'CODIGO_ACCESO_VENCIDO',
    'CODIGO_ACCESO_INVALIDADO',
    'CUENTA_POR_CONFIRMAR',
    'CUENTA_DESACTIVADA',
    'ERROR_INTERNO',
  ])('does not advance when the probe answers %s', async (codigo) => {
    const { codes } = build(probing(serverError(codigo)));
    await expect(codes.startSignIn(FIXTURE_EMAIL)).rejects.toMatchObject({ serverCode: codigo });
  });

  it('does not probe when /auth/login fails', async () => {
    const { codes, requests } = build(
      probing(serverError('CODIGO_ACCESO_INVALIDO'), serverError('CUENTA_POR_CONFIRMAR')),
    );
    await expect(codes.startSignIn(FIXTURE_EMAIL)).rejects.toMatchObject({
      serverCode: 'CUENTA_POR_CONFIRMAR',
    });
    expect(requests).toHaveLength(1);
  });

  it('returns the session when the probe signs in by chance', async () => {
    const { codes } = build(probing({ status: 200, data: LOGIN_CODE_RESPONSE }));
    expect(await codes.startSignIn(FIXTURE_EMAIL)).toMatchObject({
      kind: 'signed-in',
      session: { tokens: { accessToken: 'acceso-ficticio-1' } },
    });
  });

  it('never resends with a probe: requestCode only calls /auth/login', async () => {
    const { codes, requests } = build(answering(REQUEST_CODE_RESPONSE));
    await codes.requestCode(FIXTURE_EMAIL);
    expect(requests.map((request) => request.url)).toEqual(['/auth/login']);
  });

  it('never prints the probe code in the HTTP log', async () => {
    const lines: string[] = [];
    const http = createHttpClient({
      baseUrl: 'http://localhost:3000/backend/dev/v1',
      getApiKey: async () => 'api-key',
      getAccessToken: async () => null,
      adapter: createRecordingAdapter(probing(serverError('CODIGO_ACCESO_INVALIDO'))).adapter,
      httpLog: createHttpLog({ enabled: true, write: (line) => lines.push(line) }),
    });
    const codes = createHttpEmailCodeRepository({
      http,
      now: () => NOW,
      probeCode: async () => PROBE,
    });
    await codes.startSignIn(FIXTURE_EMAIL);
    expect(lines).toHaveLength(2);
    expect(lines.join('\n')).not.toContain(PROBE);
    expect(lines.join('\n')).not.toContain(FIXTURE_EMAIL);
  });
});

describe('randomProbeCode', () => {
  it.each([
    [[0, 0, 0, 0], '000000'],
    [[0, 0, 0, 7], '000007'],
    [[255, 255, 255, 255], String(4294967295 % 1_000_000).padStart(6, '0')],
  ])('turns the random bytes %j into the six digit text %s', async (bytes, code) => {
    jest.mocked(Crypto.getRandomBytesAsync).mockResolvedValueOnce(new Uint8Array(bytes));
    const probe = await randomProbeCode();
    expect(probe).toBe(code);
    expect(probe).toMatch(/^\d{6}$/);
  });
});
