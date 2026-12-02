/**
 * Tests for the normalized application error.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { APP_ERROR_CODES, createAppError, isAppError } from '../../../src/core/errors/app-error';

describe('createAppError', () => {
  it('builds an Error with code and status', () => {
    const error = createAppError('unauthorized', 'The session is not valid', 401);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('The session is not valid');
    expect(error.code).toBe('unauthorized');
    expect(error.status).toBe(401);
  });

  it('leaves the status undefined when it is not given', () => {
    expect(createAppError('network', 'offline').status).toBeUndefined();
  });
});

describe('isAppError', () => {
  it.each(APP_ERROR_CODES)('accepts an error with the known code %s', (code) => {
    expect(isAppError(createAppError(code, 'x'))).toBe(true);
  });

  it('rejects an Error whose code is not an AppErrorCode, like native Expo errors', () => {
    expect(isAppError(Object.assign(new Error('keychain'), { code: 'ERR_KEY_CHAIN' }))).toBe(false);
  });

  it('rejects an Error without code', () => {
    expect(isAppError(new Error('plain'))).toBe(false);
  });

  it('rejects plain objects that only look like an AppError', () => {
    expect(isAppError({ code: 'network', message: 'x' })).toBe(false);
  });

  it.each([null, undefined, 'network', 42])('rejects %p', (value) => {
    expect(isAppError(value)).toBe(false);
  });
});
