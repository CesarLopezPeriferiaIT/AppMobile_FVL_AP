/**
 * Session endpoints of the backend (POST /auth/refresh and /auth/logout) with strict
 * validation of the response envelope.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { AxiosInstance } from 'axios';

import {
  invalidResponse,
  isNonEmptyString,
  isRecord,
  readEnvelopeData,
} from '../../../core/network/api-envelope';
import type { AuthRepository, SignInResult } from '../application/ports';
import type { AuthTokens, AuthUser } from '../domain/auth-types';
import { isAccountStatus } from '../domain/account-rules';
import { MS_PER_SECOND } from '../domain/time-units';
import { postJson } from './http-request';

const REFRESH_PATH = '/auth/refresh';
const LOGOUT_PATH = '/auth/logout';
const BEARER = 'bearer';

export type CredentialsAuthRepositoryDeps = {
  readonly http: AxiosInstance;
  readonly now: () => number;
};

const isIsoDate = (value: unknown): boolean =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value));

const parseTokens = (data: Record<string, unknown>, now: number): AuthTokens => {
  const { token_acceso, token_refresh, token_type, expires_in, refresh_expires_at } = data;
  if (
    !isNonEmptyString(token_acceso) ||
    !isNonEmptyString(token_refresh) ||
    typeof token_type !== 'string' ||
    token_type.toLowerCase() !== BEARER ||
    typeof expires_in !== 'number' ||
    !Number.isFinite(expires_in) ||
    expires_in <= 0 ||
    !isIsoDate(refresh_expires_at)
  ) {
    throw invalidResponse();
  }
  return {
    accessToken: token_acceso,
    refreshToken: token_refresh,
    expiresAt: now + expires_in * MS_PER_SECOND,
  };
};

const parseUser = (data: Record<string, unknown>): AuthUser => {
  const { usuario } = data;
  // SUPUESTO: `estado` usa los mismos valores A, I, C y D; uno desconocido no deja entrar.
  if (
    !isRecord(usuario) ||
    !isNonEmptyString(usuario.uuid) ||
    !isNonEmptyString(usuario.email) ||
    !isAccountStatus(usuario.estado)
  ) {
    throw invalidResponse();
  }
  return { id: usuario.uuid, email: usuario.email, name: null, accountStatus: usuario.estado };
};

export const parseSession = (body: unknown, now: number): SignInResult => {
  const data = readEnvelopeData(body);
  if (!isRecord(data)) {
    throw invalidResponse();
  }
  return { tokens: parseTokens(data, now), user: parseUser(data) };
};

export const createCredentialsAuthRepository = ({
  http,
  now,
}: CredentialsAuthRepositoryDeps): AuthRepository => ({
  // El servidor rota el refresh token: el anterior deja de servir apenas responde.
  refresh: async (refreshToken) =>
    parseSession(await postJson(http, REFRESH_PATH, { refresh_token: refreshToken }), now()).tokens,
  revoke: async (accessToken) => {
    await postJson(http, LOGOUT_PATH, undefined, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  },
});
