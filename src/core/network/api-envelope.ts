/**
 * Reads the FVL backend envelope { message, error, code, data }; decisions are made only
 * on error.codigo, never on the message text.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { isAxiosError } from 'axios';

import { createAppError } from '../errors/app-error';

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;

export const isNonBlankString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const SUCCESS_CODE = 0;

export const invalidResponse = (): Error =>
  createAppError('invalid-response', 'The server response is not valid');

export const readEnvelopeData = (body: unknown): unknown => {
  if (
    !isRecord(body) ||
    typeof body.message !== 'string' ||
    body.error !== null ||
    body.code !== SUCCESS_CODE ||
    !('data' in body)
  ) {
    throw invalidResponse();
  }
  return body.data;
};

export const readErrorCode = (body: unknown): string | null => {
  if (!isRecord(body) || typeof body.code !== 'number' || body.data !== null) {
    return null;
  }
  const { error } = body;
  return isRecord(error) &&
    typeof error.codigo === 'string' &&
    error.codigo.length > 0 &&
    Array.isArray(error.detalles) &&
    error.detalles.every((detail) => typeof detail === 'string')
    ? error.codigo
    : null;
};

export const serverErrorCodeOf = (error: unknown): string | null =>
  isAxiosError(error) && error.response ? readErrorCode(error.response.data) : null;
