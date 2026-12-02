/**
 * What the outbox assumes about the backend contract and how an HTTP answer is
 * classified. The constants marked PENDIENTE must be confirmed with FVL.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

// PENDIENTE (FVL): nombre de la cabecera de idempotencia y confirmación de que el backend la respeta.
export const IDEMPOTENCY_HEADER = 'Idempotency-Key';

// PENDIENTE (FVL): código con el que el backend reporta un conflicto de versión.
export const CONFLICT_STATUS = 409;

export type SendOutcome =
  | { readonly kind: 'sent'; readonly body: unknown }
  | { readonly kind: 'network' }
  | { readonly kind: 'unauthorized' }
  | { readonly kind: 'conflict'; readonly server: unknown }
  | { readonly kind: 'rejected'; readonly reason: string }
  | { readonly kind: 'transient'; readonly reason: string };

export type HttpFailureKind = 'unauthorized' | 'conflict' | 'rejected' | 'transient';

const UNAUTHORIZED = 401;
// 408 y 429 son 4xx pero temporales: reenviar más tarde puede funcionar.
const RETRYABLE_CLIENT_STATUSES: readonly number[] = [408, 429];

export const classifyHttpFailure = (status: number): HttpFailureKind => {
  if (status === UNAUTHORIZED) {
    return 'unauthorized';
  }
  if (status === CONFLICT_STATUS) {
    return 'conflict';
  }
  if (status >= 400 && status < 500 && !RETRYABLE_CLIENT_STATUSES.includes(status)) {
    return 'rejected';
  }
  return 'transient';
};

const MAX_REASON_LENGTH = 200;

// El motivo se guarda en la base: se acota para no almacenar respuestas enormes.
export const describeFailure = (status: number, message: string | null): string => {
  const reason = message ? `HTTP ${status}: ${message}` : `HTTP ${status}`;
  return reason.length > MAX_REASON_LENGTH ? reason.slice(0, MAX_REASON_LENGTH) : reason;
};
