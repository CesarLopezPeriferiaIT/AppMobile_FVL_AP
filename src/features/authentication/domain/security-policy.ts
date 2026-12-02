/**
 * Security policy of the local access. These values belong to FVL; this is
 * the only file to change when they are defined or updated.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { SimplePinPattern } from './pin-rules';

export type SecurityPolicy = {
  readonly maxPinAttempts: number;
  readonly pinValidityDays: number | null;
  readonly simplePinPatterns: readonly SimplePinPattern[] | null;
  readonly offlineMaxDays: number | null;
  readonly lockAfterBackgroundMs: number | null;
};

// PENDIENTE: 5 intentos fallidos bloquean el PIN y obligan a entrar con correo y código.
export const MAX_PIN_ATTEMPTS = 5;

export const PIN_VALIDITY_DAYS: number | null = 90;

export const SIMPLE_PIN_PATTERNS: readonly SimplePinPattern[] | null = [
  'repeated',
  'ascending',
  'descending',
];

// Sesión: días sin validar con el servidor tras los que el PIN no basta y se pide un código nuevo. null = sin límite.
export const OFFLINE_MAX_DAYS: number | null = 60;

// PENDIENTE de FVL: tiempo en segundo plano tras el que se vuelve a pedir el PIN. null = desactivado.
export const LOCK_AFTER_BACKGROUND_MS: number | null = null;

export const securityPolicy: SecurityPolicy = {
  maxPinAttempts: MAX_PIN_ATTEMPTS,
  pinValidityDays: PIN_VALIDITY_DAYS,
  simplePinPatterns: SIMPLE_PIN_PATTERNS,
  offlineMaxDays: OFFLINE_MAX_DAYS,
  lockAfterBackgroundMs: LOCK_AFTER_BACKGROUND_MS,
};
