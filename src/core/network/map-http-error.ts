/**
 * Maps HTTP client failures to normalized application errors, deciding only on the backend
 * error.codigo.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { isAxiosError } from 'axios';

import { createAppError, type AppError, type AppErrorCode } from '../errors/app-error';
import { readErrorCode } from './api-envelope';

// Los códigos de sesión rechazada comparten 'unauthorized' con las credenciales inválidas:
// quien necesita distinguirlos lee `serverCode`.
const CODE_BY_SERVER_CODE: Readonly<Record<string, AppErrorCode>> = {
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

export const mapHttpError = (error: unknown): AppError => {
  if (!isAxiosError(error)) {
    return createAppError('unknown', 'Unexpected error');
  }
  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
    return createAppError('timeout', 'The server took too long to answer');
  }
  if (!error.response) {
    return createAppError('network', 'The server could not be reached');
  }
  const { status, data } = error.response;
  const serverCode = readErrorCode(data);
  if (serverCode === null) {
    return createAppError('invalid-response', 'The error response is not valid', status);
  }
  // Un código nuevo del backend no se interpreta: falla sin reintentos.
  const code = CODE_BY_SERVER_CODE[serverCode] ?? 'unknown';
  return createAppError(code, 'The request failed', status, serverCode);
};
