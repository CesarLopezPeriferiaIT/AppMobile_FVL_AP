/**
 * Tests for the error to message mapping.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createAppError, type AppErrorCode } from '../../../../src/core/errors/app-error';
import {
  SERVER_CODE_MESSAGE_IDS,
  toErrorMessage,
} from '../../../../src/features/authentication/presentation/error-messages';
import { errorMessage } from '../../../../src/core/errors/error-catalog';
import { SERVER_ERROR_STATUS } from '../../../support/backend-fixtures';

const FALLBACK = 'Mensaje de respaldo.';

describe('toErrorMessage', () => {
  it.each<[string, AppErrorCode, string]>([
    ['CODIGO_ACCESO_INVALIDO', 'unauthorized', 'El código no es correcto. Intente de nuevo.'],
    ['CODIGO_ACCESO_VENCIDO', 'unauthorized', 'El código venció. Solicite uno nuevo.'],
    [
      'CODIGO_ACCESO_INVALIDADO',
      'rate-limited',
      'Superó el número de intentos. Solicite un código nuevo.',
    ],
    ['RATE_LIMIT_EXCEDIDO', 'rate-limited', 'Espere unos momentos antes de solicitar otro código.'],
    ['SESION_INVALIDA', 'unauthorized', 'Su sesión venció. Ingrese con su correo para continuar.'],
    ['TOKEN_INVALIDO', 'unauthorized', 'Su sesión venció. Ingrese con su correo para continuar.'],
    ['ERROR_INTERNO', 'unknown', 'Hubo un error con la conexión. Comuníquese con soporte.'],
  ])('decides by the codigo %s, not by the app code', (serverCode, code, message) => {
    expect(toErrorMessage(createAppError(code, 'x', 400, serverCode), FALLBACK)).toBe(message);
  });

  it.each<[AppErrorCode, string]>([
    ['network', 'No hay conexión a internet.'],
    ['timeout', 'Tiempo de espera agotado. Verifique su conexión e intente de nuevo.'],
    ['captcha', 'No se pudo verificar que usted no es un robot. Intente de nuevo.'],
    ['invalid-response', 'Hubo un error con la conexión. Comuníquese con soporte.'],
    [
      'storage',
      'No fue posible acceder al almacenamiento seguro del dispositivo. Intente de nuevo.',
    ],
  ])('maps the app code %s when there is no codigo', (code, message) => {
    expect(toErrorMessage(createAppError(code, 'x'), FALLBACK)).toBe(message);
  });

  it('shows the server failure message for a 5xx without known codigo', () => {
    expect(toErrorMessage(createAppError('unknown', 'x', 503), FALLBACK)).toBe(
      'Hubo un error con la conexión. Comuníquese con soporte.',
    );
  });

  it('shows EX-03 when the email is already registered', () => {
    expect(
      toErrorMessage(createAppError('conflict', 'x', 409, 'USUARIO_YA_EXISTE'), FALLBACK),
    ).toBe(errorMessage('EX-03'));
  });

  it.each([
    ['CREDENCIALES_INVALIDAS', 'unauthorized', 401, 'EX-17'],
    ['CUENTA_POR_CONFIRMAR', 'account-pending', 403, 'EX-17'],
    ['USUARIO_NO_ENCONTRADO', 'unknown', 404, 'EX-17'],
    ['CUENTA_DESACTIVADA', 'account-disabled', 403, 'N-20'],
    ['CUENTA_INACTIVA', 'account-inactive', 403, 'N-20'],
    ['RATE_LIMIT_EXCEDIDO', 'rate-limited', 429, 'N-04'],
  ] as const)('shows the login message of %s', (serverCode, code, status, id) => {
    expect(toErrorMessage(createAppError(code, 'x', status, serverCode), FALLBACK)).toBe(
      errorMessage(id),
    );
  });

  it.each([
    ['account-pending', 'EX-17'],
    ['account-inactive', 'N-20'],
    ['account-disabled', 'N-20'],
  ] as const)('shows the message of a local %s account issue', (code, id) => {
    expect(toErrorMessage(createAppError(code, 'x'), FALLBACK)).toBe(errorMessage(id));
  });

  it.each([
    ['the sign in by default', undefined, 'EX-19'],
    ['the sign in', 'EX-19', 'EX-19'],
    ['the registration', 'EX-05', 'EX-05'],
  ] as const)('shows the offline message of %s', (_label, offlineId, id) => {
    expect(toErrorMessage(createAppError('network', 'x'), FALLBACK, offlineId)).toBe(
      errorMessage(id),
    );
  });

  it('falls back for an account that is already confirmed', () => {
    expect(
      toErrorMessage(createAppError('conflict', 'x', 409, 'CUENTA_YA_CONFIRMADA'), FALLBACK),
    ).toBe(FALLBACK);
  });

  it.each([
    ['VALIDACION_FALLIDA', 'invalid-input', 'N-11'],
    ['CATALOGO_INVALIDO', 'invalid-input', 'N-11'],
    ['CODIGO_CONFIRMACION_INVALIDO', 'unauthorized', 'N-01'],
    ['CODIGO_CONFIRMACION_VENCIDO', 'unauthorized', 'N-02'],
    ['CODIGO_CONFIRMACION_INVALIDADO', 'rate-limited', 'N-03'],
  ] as const)('shows the generic text of %s without its details', (serverCode, code, id) => {
    expect(toErrorMessage(createAppError(code, 'x', 400, serverCode), FALLBACK)).toBe(
      errorMessage(id),
    );
  });

  it.each([
    ['an unmapped codigo with a 4xx', createAppError('unknown', 'x', 403, 'API_KEY_SIN_PERMISO')],
    ['an error that is not an AppError', new Error('boom')],
    ['a value that is not an error', 'texto'],
  ])('falls back for %s', (_label, error) => {
    expect(toErrorMessage(error, FALLBACK)).toBe(FALLBACK);
  });

  it('only maps codigos that the backend sends', () => {
    expect(
      Object.keys(SERVER_CODE_MESSAGE_IDS).filter((codigo) => !(codigo in SERVER_ERROR_STATUS)),
    ).toEqual([]);
  });
});
