/**
 * Tests for the registration repository against the real backend contract.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createHttpRegistrationRepository } from '../../../../src/features/authentication/infrastructure/http-registration-repository';
import {
  ACCOUNT_REGISTERED_RESPONSE,
  EMAIL_CONFIRMED_RESPONSE,
  FIXTURE_EMAIL,
  serverError,
  successEnvelope,
} from '../../../support/backend-fixtures';
import { createRecordingHttp, type Responder } from '../../../support/fakes';

const REGISTRATION = {
  email: FIXTURE_EMAIL,
  termsAccepted: true,
  roleCode: 1,
  departmentCode: '76',
  municipalityCode: '76001',
};

const build = (respond: Responder) => {
  const { http, requests } = createRecordingHttp(respond);
  return {
    registration: createHttpRegistrationRepository({ http }),
    requests,
  };
};

const answering =
  (data: unknown, status = 200): Responder =>
  async () => ({ status, data });

describe('createHttpRegistrationRepository.register', () => {
  it('posts the contract body without a password', async () => {
    const { registration, requests } = build(answering(ACCOUNT_REGISTERED_RESPONSE, 201));
    await registration.register(REGISTRATION);
    expect(requests[0]).toMatchObject({
      url: '/auth/register',
      method: 'post',
      data: {
        email: FIXTURE_EMAIL,
        tyc: true,
        codigo_departamento: '76',
        codigo_municipio: '76001',
        codigo_rol: 1,
      },
    });
  });

  it('rejects a 201 without the confirmation email sent as invalid-response', async () => {
    const { registration } = build(
      answering(
        successEnvelope({
          ...(ACCOUNT_REGISTERED_RESPONSE.data as object),
          correo_confirmacion_enviado: false,
        }),
        201,
      ),
    );
    await expect(registration.register(REGISTRATION)).rejects.toMatchObject({
      code: 'invalid-response',
    });
  });

  it.each([
    ['USUARIO_YA_EXISTE', 'conflict', 409],
    ['CATALOGO_INVALIDO', 'invalid-input', 400],
    ['VALIDACION_FALLIDA', 'invalid-input', 400],
    ['RATE_LIMIT_EXCEDIDO', 'rate-limited', 429],
    ['ERROR_INTERNO', 'unknown', 500],
  ] as const)('maps %s keeping its codigo', async (codigo, code, status) => {
    const { registration } = build(async () => serverError(codigo));
    await expect(registration.register(REGISTRATION)).rejects.toMatchObject({
      code,
      status,
      serverCode: codigo,
    });
  });

  it('never sends a password field', async () => {
    const { registration, requests } = build(answering(ACCOUNT_REGISTERED_RESPONSE, 201));
    await registration.register(REGISTRATION);
    expect(requests[0]?.data).not.toHaveProperty('password');
  });
});

describe('createHttpRegistrationRepository.confirmEmail', () => {
  it('posts email and codigo to /auth/confirm-email', async () => {
    const { registration, requests } = build(answering(EMAIL_CONFIRMED_RESPONSE));
    await registration.confirmEmail(FIXTURE_EMAIL, '123456');
    expect(requests[0]).toMatchObject({
      url: '/auth/confirm-email',
      method: 'post',
      data: { email: FIXTURE_EMAIL, codigo: '123456' },
    });
  });

  it.each([
    ['CODIGO_CONFIRMACION_INVALIDO', 'unauthorized'],
    ['CODIGO_CONFIRMACION_VENCIDO', 'unauthorized'],
    ['CODIGO_CONFIRMACION_INVALIDADO', 'rate-limited'],
  ] as const)('maps %s keeping its codigo', async (codigo, code) => {
    const { registration } = build(async () => serverError(codigo));
    await expect(registration.confirmEmail(FIXTURE_EMAIL, '123456')).rejects.toMatchObject({
      code,
      serverCode: codigo,
    });
  });

  it('maps a timeout to timeout', async () => {
    const { http } = createRecordingHttp(async () => {
      throw Object.assign(new Error('timeout of 15000ms exceeded'), {
        isAxiosError: true,
        code: 'ECONNABORTED',
      });
    });
    await expect(
      createHttpRegistrationRepository({ http }).confirmEmail(FIXTURE_EMAIL, '123456'),
    ).rejects.toMatchObject({ code: 'timeout' });
  });
});
