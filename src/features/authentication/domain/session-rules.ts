/**
 * Pure rules that decide whether a stored token can still be used.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { AuthTokens } from './auth-types';

// Margen para no usar un token que vence mientras la petición va en camino.
const REFRESH_MARGIN_MS = 60_000;

export const isExpired = (tokens: AuthTokens, now: number): boolean => now >= tokens.expiresAt;

export const needsRefresh = (tokens: AuthTokens, now: number): boolean =>
  now >= tokens.expiresAt - REFRESH_MARGIN_MS;

const DAY_MS = 24 * 60 * 60 * 1000;

// Con null la regla está desactivada: el PIN basta sin importar cuánto tiempo pasó sin red.
export const isOfflineWindowExpired = (
  lastServerValidationAt: number,
  now: number,
  offlineMaxDays: number | null,
): boolean => offlineMaxDays !== null && now - lastServerValidationAt > offlineMaxDays * DAY_MS;

export const shouldLockAfterBackground = (
  backgroundedAt: number | null,
  now: number,
  lockAfterBackgroundMs: number | null,
): boolean =>
  lockAfterBackgroundMs !== null &&
  backgroundedAt !== null &&
  now - backgroundedAt >= lockAfterBackgroundMs;
