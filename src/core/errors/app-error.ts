/**
 * Normalized application error carrying a stable code (and, when the backend
 * sent one, its stable error code) and no sensitive data.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export const APP_ERROR_CODES = [
  'network',
  'timeout',
  'captcha',
  'unauthorized',
  'invalid-input',
  'invalid-response',
  'storage',
  'account-inactive',
  'account-pending',
  'account-disabled',
  'rate-limited',
  'conflict',
  'unknown',
] as const;

export type AppErrorCode = (typeof APP_ERROR_CODES)[number];

export type AppError = Error & {
  readonly code: AppErrorCode;
  readonly status?: number;
  // Código estable que envió el backend (error.codigo); nunca se muestra al usuario.
  readonly serverCode?: string;
};

export const createAppError = (
  code: AppErrorCode,
  message: string,
  status?: number,
  serverCode?: string,
): AppError => Object.assign(new Error(message), { code, status, serverCode });

const isAppErrorCode = (value: unknown): value is AppErrorCode =>
  APP_ERROR_CODES.some((code) => code === value);

// Los errores nativos de Expo también traen `code` (p. ej. ERR_…); solo se aceptan los códigos propios.
export const isAppError = (value: unknown): value is AppError =>
  value instanceof Error && 'code' in value && isAppErrorCode(value.code);
