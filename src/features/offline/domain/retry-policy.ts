/**
 * Exponential backoff with a cap for outbox entries that failed for a
 * temporary reason (server error, timeout, rate limit). Pure functions: the
 * random number for the jitter is received as a parameter.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export type RetryPolicy = {
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
  readonly maxAttempts: number;
};

// Valores técnicos (no de FVL): 30 s, 1 min, 2 min… hasta 30 min, y 8 intentos antes de pasar a failed.
export const RETRY_POLICY: RetryPolicy = {
  baseDelayMs: 30_000,
  maxDelayMs: 30 * 60_000,
  maxAttempts: 8,
};

// `attempts` ya incluye el intento que acaba de fallar; `random` está en [0, 1).
export const retryDelayMs = (attempts: number, random: number, policy: RetryPolicy): number => {
  const exponential = policy.baseDelayMs * 2 ** Math.max(0, attempts - 1);
  const capped = Math.min(policy.maxDelayMs, exponential);
  // Jitter "equal": entre 50 % y 100 % de la espera, para que los teléfonos no reintenten a la vez tras una caída.
  return Math.round(capped / 2 + (capped / 2) * random);
};

export const hasExhaustedAttempts = (attempts: number, policy: RetryPolicy): boolean =>
  attempts >= policy.maxAttempts;
