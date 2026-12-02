/**
 * HTTP client for user routes: adds Bearer and X-API-Key and, on an invalid token, renews
 * the session once (shared by concurrent requests) and retries.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { isAxiosError, type AxiosInstance } from 'axios';

import { serverErrorCodeOf } from './api-envelope';
import { createHttpClient, type HttpClientDeps } from './http-client';
import { defaultHttpLog } from './http-log';
import { singleFlight } from './single-flight';

declare module 'axios' {
  interface AxiosRequestConfig {
    // Marca la petición repetida tras renovar, para no entrar en un ciclo de 401.
    readonly fvlRetriedAfterRefresh?: boolean;
  }
}

export type SessionRefreshResult = 'refreshed' | 'rejected' | 'unavailable';

export type AuthenticatedHttpClientDeps = HttpClientDeps & {
  readonly refreshSession: () => Promise<SessionRefreshResult>;
  readonly onSessionRejected: () => void;
  readonly onSessionRefreshed?: () => void;
};

// Solo estos códigos significan "el token no sirve"; un 401 por API Key o credenciales nunca renueva.
const TOKEN_REJECTED_CODES: readonly string[] = ['TOKEN_INVALIDO', 'TOKEN_REQUERIDO'];

const isTokenRejected = (error: unknown): boolean => {
  const serverCode = serverErrorCodeOf(error);
  return serverCode !== null && TOKEN_REJECTED_CODES.includes(serverCode);
};

export const createAuthenticatedHttpClient = ({
  refreshSession,
  onSessionRejected,
  onSessionRefreshed,
  ...http
}: AuthenticatedHttpClientDeps): AxiosInstance => {
  const httpLog = http.httpLog ?? defaultHttpLog();
  const client = createHttpClient({ ...http, httpLog });
  const refreshOnce = singleFlight(async () => {
    httpLog.event('token-refresh');
    return refreshSession();
  });

  client.interceptors.response.use(undefined, async (error: unknown) => {
    if (
      !isAxiosError(error) ||
      !isTokenRejected(error) ||
      !error.config ||
      error.config.fvlRetriedAfterRefresh
    ) {
      throw error;
    }
    const result = await refreshOnce();
    if (result === 'refreshed') {
      onSessionRefreshed?.();
      httpLog.event('retry-after-401', error.config);
      return client.request({ ...error.config, fvlRetriedAfterRefresh: true });
    }
    if (result === 'rejected') {
      onSessionRejected();
    }
    throw error;
  });

  return client;
};
