/**
 * Tests for the environment loader: both variables are required and the base
 * URL is built from the host and the environment.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  getEnvironment,
  isConfigurationError,
  loadEnvironment,
  type AppEnvironment,
} from '../../../src/core/config/environment';

const ENVIRONMENTS: readonly AppEnvironment[] = ['dev', 'qas', 'prd'];
const HOST = 'https://api.example.com/';

describe('loadEnvironment', () => {
  it.each(ENVIRONMENTS)('builds the base URL for %s without a trailing slash', (appEnvironment) => {
    expect(
      loadEnvironment({ EXPO_PUBLIC_APP_ENV: appEnvironment, EXPO_PUBLIC_API_HOST: HOST }),
    ).toEqual({
      appEnvironment,
      apiBaseUrl: `https://api.example.com/backend/${appEnvironment}/v1`,
    });
  });

  it('accepts a local http host for development', () => {
    expect(
      loadEnvironment({ EXPO_PUBLIC_APP_ENV: 'dev', EXPO_PUBLIC_API_HOST: 'http://localhost:3000' })
        .apiBaseUrl,
    ).toBe('http://localhost:3000/backend/dev/v1');
  });

  it.each(ENVIRONMENTS)('requires the host in %s', (appEnvironment) => {
    expect(() => loadEnvironment({ EXPO_PUBLIC_APP_ENV: appEnvironment })).toThrow(
      /EXPO_PUBLIC_API_HOST/,
    );
  });

  it('requires a non-empty host', () => {
    expect(() => loadEnvironment({ EXPO_PUBLIC_APP_ENV: 'dev', EXPO_PUBLIC_API_HOST: '' })).toThrow(
      /EXPO_PUBLIC_API_HOST/,
    );
  });
});

describe('loadEnvironment validation', () => {
  it('requires EXPO_PUBLIC_APP_ENV', () => {
    expect(() => loadEnvironment({ EXPO_PUBLIC_API_HOST: HOST })).toThrow(/EXPO_PUBLIC_APP_ENV/);
  });

  it.each([
    ['qas', 'http://api.example.com'],
    ['prd', 'http://api.example.com'],
    ['qas', 'api.example.com'],
    ['prd', 'ftp://api.example.com'],
    ['prd', ' https://api.example.com'],
  ] as const)('rejects a host without https in %s (%s)', (appEnvironment, host) => {
    expect(() =>
      loadEnvironment({ EXPO_PUBLIC_APP_ENV: appEnvironment, EXPO_PUBLIC_API_HOST: host }),
    ).toThrow(/EXPO_PUBLIC_API_HOST must use https/);
  });

  it.each(['https://api.example.com', 'HTTPS://api.example.com'])('accepts %s in prd', (host) => {
    expect(
      loadEnvironment({ EXPO_PUBLIC_APP_ENV: 'prd', EXPO_PUBLIC_API_HOST: host }).apiBaseUrl,
    ).toMatch(/\/backend\/prd\/v1$/);
  });

  it('rejects an unknown environment', () => {
    expect(() =>
      loadEnvironment({ EXPO_PUBLIC_APP_ENV: 'staging', EXPO_PUBLIC_API_HOST: HOST }),
    ).toThrow('Invalid EXPO_PUBLIC_APP_ENV: staging');
  });
});

describe('getEnvironment', () => {
  const original = { ...process.env };

  afterEach(() => {
    process.env = { ...original };
  });

  it('reads the EXPO_PUBLIC_* variables from process.env', () => {
    process.env.EXPO_PUBLIC_APP_ENV = 'qas';
    process.env.EXPO_PUBLIC_API_HOST = HOST;
    expect(getEnvironment()).toEqual({
      appEnvironment: 'qas',
      apiBaseUrl: 'https://api.example.com/backend/qas/v1',
    });
  });
});

describe('configuration errors', () => {
  const catchError = (run: () => unknown): unknown => {
    try {
      run();
    } catch (error) {
      return error;
    }
    throw new Error('expected a configuration error');
  };

  it.each([
    ['a missing environment', { EXPO_PUBLIC_API_HOST: HOST }, 'EXPO_PUBLIC_APP_ENV'],
    ['an unknown environment', { EXPO_PUBLIC_APP_ENV: 'secreto-123' }, 'EXPO_PUBLIC_APP_ENV'],
    ['a missing host', { EXPO_PUBLIC_APP_ENV: 'qas' }, 'EXPO_PUBLIC_API_HOST'],
    [
      'an http host in prd',
      { EXPO_PUBLIC_APP_ENV: 'prd', EXPO_PUBLIC_API_HOST: 'http://secreto.example' },
      'EXPO_PUBLIC_API_HOST',
    ],
  ])('names the variable for %s', (_label, raw, variable) => {
    const error = catchError(() => loadEnvironment(raw));
    expect(isConfigurationError(error)).toBe(true);
    expect(error).toMatchObject({ kind: 'configuration', variable });
  });

  it('keeps an insecure host out of the error message', () => {
    const error = catchError(() =>
      loadEnvironment({
        EXPO_PUBLIC_APP_ENV: 'qas',
        EXPO_PUBLIC_API_HOST: 'http://secreto.example',
      }),
    );
    expect(String(error)).not.toContain('secreto');
  });

  it('keeps the invalid value out of the variable name shown to the user', () => {
    const error = catchError(() => loadEnvironment({ EXPO_PUBLIC_APP_ENV: 'secreto-123' }));
    expect(isConfigurationError(error) && error.variable).toBe('EXPO_PUBLIC_APP_ENV');
  });

  it.each([new Error('boom'), { kind: 'configuration', variable: 'X' }, null])(
    'does not treat %p as a configuration error',
    (value) => {
      expect(isConfigurationError(value)).toBe(false);
    },
  );
});
