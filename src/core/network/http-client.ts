/**
 * HTTP client for the backend: adds the installation API key and the user token, and renews
 * a rejected API key once before retrying.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { create, isAxiosError, type AxiosAdapter, type AxiosInstance } from 'axios';

import { serverErrorCodeOf } from './api-envelope';
import type { ApRouteResolver } from './ap-routes';
import { defaultHttpLog, type HttpLog } from './http-log';

declare module 'axios' {
  interface AxiosRequestConfig {
    // Marca la petición repetida tras renovar la API Key, para no entrar en un ciclo.
    readonly fvlRetriedAfterApiKey?: boolean;
  }
}

const REQUEST_TIMEOUT_MS = 15_000;

const API_KEY_REJECTED_CODES: readonly string[] = [
  'API_KEY_REQUERIDA',
  'API_KEY_INVALIDA',
  'API_KEY_REVOCADA',
];

export type HttpClientDeps = {
  readonly baseUrl: string;
  readonly resolveApRoute?: ApRouteResolver;
  readonly getApiKey: () => Promise<string | null>;
  readonly getAccessToken: () => Promise<string | null>;
  // Borra la llave y registra otra. Sin ella, un rechazo de la llave se propaga tal cual.
  readonly renewApiKey?: () => Promise<unknown>;
  // Solo para pruebas: sustituye el transporte de red de axios.
  readonly adapter?: AxiosAdapter;
  readonly httpLog?: HttpLog;
};

const isApiKeyRejected = (error: unknown): boolean => {
  const serverCode = serverErrorCodeOf(error);
  return serverCode !== null && API_KEY_REJECTED_CODES.includes(serverCode);
};

export const createHttpClient = ({
  baseUrl,
  resolveApRoute,
  getApiKey,
  getAccessToken,
  renewApiKey,
  adapter,
  httpLog = defaultHttpLog(),
}: HttpClientDeps): AxiosInstance => {
  const client = create({
    baseURL: baseUrl,
    timeout: REQUEST_TIMEOUT_MS,
    headers: { Accept: 'application/json' },
    ...(adapter ? { adapter } : {}),
  });

  client.interceptors.request.use(async (config) => {
    const [apiKey, accessToken] = await Promise.all([getApiKey(), getAccessToken()]);
    if (apiKey) {
      config.headers.set('X-API-Key', apiKey);
    }
    if (accessToken) {
      config.headers.set('Authorization', `Bearer ${accessToken}`);
    }
    // En un reintento la ruta ya viene resuelta: sin el prefijo /ap no se vuelve a cambiar.
    const route = resolveApRoute?.(config.url ?? '');
    if (route) {
      config.baseURL = route.baseUrl;
      config.url = route.path;
    }
    httpLog.started(config);
    return config;
  });

  client.interceptors.response.use(
    (response) => {
      httpLog.finished(response);
      return response;
    },
    (error: unknown) => {
      if (isAxiosError(error)) {
        httpLog.failed(error);
      }
      throw error;
    },
  );

  client.interceptors.response.use(undefined, async (error: unknown) => {
    if (
      !renewApiKey ||
      !isAxiosError(error) ||
      !error.config ||
      error.config.fvlRetriedAfterApiKey ||
      !isApiKeyRejected(error)
    ) {
      throw error;
    }
    httpLog.event('api-key-renewal');
    try {
      await renewApiKey();
    } catch {
      // Sin llave nueva no hay reintento: se informa el rechazo original.
      throw error;
    }
    httpLog.event('retry-after-401', error.config);
    return client.request({ ...error.config, fvlRetriedAfterApiKey: true });
  });

  return client;
};
