/**
 * Public runtime configuration injected by Expo at build time.
 * EXPO_PUBLIC_* values end up inside the binary, so none of them can be a secret.
 * Outside dev the backend host must use https.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export type AppEnvironment = 'dev' | 'qas' | 'prd';

export type Environment = {
  readonly appEnvironment: AppEnvironment;
  readonly apiBaseUrl: string;
};

// Lleva solo el nombre de la variable: la pantalla de error nunca debe mostrar valores.
export type ConfigurationError = Error & {
  readonly kind: 'configuration';
  readonly variable: string;
};

type RawEnvironment = Readonly<Record<string, string | undefined>>;

const API_VERSION = 'v1';

const configurationError = (variable: string, message: string): ConfigurationError =>
  Object.assign(new Error(message), { kind: 'configuration' as const, variable });

export const isConfigurationError = (value: unknown): value is ConfigurationError =>
  value instanceof Error &&
  'kind' in value &&
  value.kind === 'configuration' &&
  'variable' in value &&
  typeof value.variable === 'string';

const requireValue = (raw: RawEnvironment, name: string): string => {
  const value = raw[name];
  if (!value) {
    throw configurationError(name, `Missing environment variable ${name}`);
  }
  return value;
};

const parseAppEnvironment = (value: string): AppEnvironment => {
  if (value === 'dev' || value === 'qas' || value === 'prd') {
    return value;
  }
  throw configurationError('EXPO_PUBLIC_APP_ENV', `Invalid EXPO_PUBLIC_APP_ENV: ${value}`);
};

const toBaseUrl = (host: string, appEnvironment: AppEnvironment): string =>
  `${host.replace(/\/+$/, '')}/backend/${appEnvironment}/${API_VERSION}`;

// Fuera de dev, un host sin https enviaría credenciales y tokens sin cifrar. El mensaje no lleva el valor.
const requireSecureHost = (host: string, appEnvironment: AppEnvironment): string => {
  if (appEnvironment !== 'dev' && !/^https:\/\//i.test(host)) {
    throw configurationError(
      'EXPO_PUBLIC_API_HOST',
      `EXPO_PUBLIC_API_HOST must use https:// in ${appEnvironment}`,
    );
  }
  return host;
};

export const loadEnvironment = (raw: RawEnvironment): Environment => {
  const appEnvironment = parseAppEnvironment(requireValue(raw, 'EXPO_PUBLIC_APP_ENV'));
  const host = requireSecureHost(requireValue(raw, 'EXPO_PUBLIC_API_HOST'), appEnvironment);
  return { appEnvironment, apiBaseUrl: toBaseUrl(host, appEnvironment) };
};

// Expo solo sustituye process.env.EXPO_PUBLIC_* cuando se accede por nombre; pasar process.env completo no funciona.
export const getEnvironment = (): Environment =>
  loadEnvironment({
    EXPO_PUBLIC_APP_ENV: process.env.EXPO_PUBLIC_APP_ENV,
    EXPO_PUBLIC_API_HOST: process.env.EXPO_PUBLIC_API_HOST,
  });
