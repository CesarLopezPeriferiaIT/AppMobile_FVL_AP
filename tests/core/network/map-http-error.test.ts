/**
 * Tests for translating HTTP failures into application errors, deciding only
 * on the backend error.codigo of each real error envelope.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { AxiosError } from 'axios';

import type { AppErrorCode } from '../../../src/core/errors/app-error';
import { mapHttpError } from '../../../src/core/network/map-http-error';
import { errorEnvelope, serverError, type ServerErrorCode } from '../../support/backend-fixtures';
import { createRecordingHttp, type Responder } from '../../support/fakes';

const failWith = async (respond: Responder): Promise<unknown> => {
  const { http } = createRecordingHttp(respond);
  return http.get('/any').then(
    () => {
      throw new Error('the request should have failed');
    },
    (error: unknown) => error,
  );
};

const EXPECTED: Readonly<Record<ServerErrorCode, AppErrorCode>> = {
  VALIDACION_FALLIDA: 'invalid-input',
  CATALOGO_INVALIDO: 'invalid-input',
  CREDENCIALES_INVALIDAS: 'unauthorized',
  CUENTA_POR_CONFIRMAR: 'account-pending',
  CUENTA_INACTIVA: 'account-inactive',
  CUENTA_NO_ACTIVA: 'account-inactive',
  CUENTA_DESACTIVADA: 'account-disabled',
  RATE_LIMIT_EXCEDIDO: 'rate-limited',
  USUARIO_YA_EXISTE: 'conflict',
  CUENTA_YA_CONFIRMADA: 'conflict',
  USUARIO_NO_ENCONTRADO: 'unknown',
  CODIGO_ACCESO_INVALIDO: 'unauthorized',
  CODIGO_ACCESO_VENCIDO: 'unauthorized',
  CODIGO_ACCESO_INVALIDADO: 'rate-limited',
  CODIGO_ACCESO_NO_EXISTE: 'unauthorized',
  CODIGO_CONFIRMACION_INVALIDO: 'unauthorized',
  CODIGO_CONFIRMACION_VENCIDO: 'unauthorized',
  CODIGO_CONFIRMACION_INVALIDADO: 'rate-limited',
  TOKEN_INVALIDO: 'unauthorized',
  TOKEN_REQUERIDO: 'unauthorized',
  SESION_INVALIDA: 'unauthorized',
  API_KEY_REQUERIDA: 'unknown',
  API_KEY_INVALIDA: 'unknown',
  API_KEY_REVOCADA: 'unknown',
  API_KEY_SIN_PERMISO: 'unknown',
  ERROR_INTERNO: 'unknown',
};

describe('mapHttpError', () => {
  it.each(['ECONNABORTED', 'ETIMEDOUT'])(
    'maps the %s timeout to timeout, not to network',
    (code) => {
      expect(mapHttpError(new AxiosError('timeout of 15000ms exceeded', code))).toMatchObject({
        code: 'timeout',
      });
    },
  );

  it('maps a request without response to network', async () => {
    expect(mapHttpError(await failWith(async () => ({ status: 0, data: null })))).toMatchObject({
      code: 'network',
    });
  });

  it.each(Object.entries(EXPECTED) as [ServerErrorCode, AppErrorCode][])(
    'maps %s to %s keeping the server code and the status',
    async (codigo, code) => {
      const response = serverError(codigo);
      const mapped = mapHttpError(await failWith(async () => response));
      expect(mapped).toMatchObject({ code, serverCode: codigo, status: response.status });
    },
  );

  it('decides by codigo, never by the HTTP status', async () => {
    const mapped = mapHttpError(
      await failWith(async () => ({
        status: 401,
        data: errorEnvelope('RATE_LIMIT_EXCEDIDO', 401),
      })),
    );
    expect(mapped).toMatchObject({ code: 'rate-limited' });
  });

  it('maps a well formed but unknown codigo to unknown', async () => {
    const mapped = mapHttpError(
      await failWith(async () => ({ status: 418, data: errorEnvelope('CODIGO_NUEVO', 418) })),
    );
    expect(mapped).toMatchObject({ code: 'unknown', serverCode: 'CODIGO_NUEVO' });
  });

  it.each([
    ['no body', null],
    ['a plain text body', 'Bad Gateway'],
    ['an error without codigo', { message: 'x', error: { detalles: [] }, code: 401, data: null }],
    [
      'detalles that are not text',
      { message: 'x', error: { codigo: 'X', detalles: [1] }, code: 401, data: null },
    ],
    ['a success envelope', { message: 'x', error: null, code: 0, data: {} }],
    [
      'data that is not null',
      { message: 'x', error: { codigo: 'X', detalles: [] }, code: 401, data: {} },
    ],
    [
      'a code that is not a number',
      { message: 'x', error: { codigo: 'X', detalles: [] }, code: '401', data: null },
    ],
  ])('maps an error response with %s to invalid-response', async (_label, data) => {
    expect(mapHttpError(await failWith(async () => ({ status: 401, data })))).toMatchObject({
      code: 'invalid-response',
      status: 401,
    });
  });

  it('never reads message nor detalles', async () => {
    const mapped = mapHttpError(await failWith(async () => serverError('CREDENCIALES_INVALIDAS')));
    expect(mapped.message).not.toMatch(/english|unstable/);
  });

  it('maps anything that is not an axios error to unknown', () => {
    expect(mapHttpError(new Error('boom'))).toMatchObject({ code: 'unknown' });
    expect(mapHttpError('boom')).toMatchObject({ code: 'unknown' });
  });

  it('never carries the original request data', async () => {
    const mapped = mapHttpError(await failWith(async () => serverError('ERROR_INTERNO')));
    expect(Object.keys(mapped)).not.toContain('config');
    expect(Object.keys(mapped)).not.toContain('response');
  });
});
