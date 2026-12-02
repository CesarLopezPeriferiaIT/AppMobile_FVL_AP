/**
 * Delivers outbox requests through the authenticated HTTP client, which
 * already renews the session once on a 401. A 401 that still comes back is
 * therefore definitive. Every send carries the idempotency key.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { isAxiosError, type AxiosInstance } from 'axios';

import type { OutboxTransport } from '../application/outbox-transport';
import {
  classifyHttpFailure,
  describeFailure,
  IDEMPOTENCY_HEADER,
  type SendOutcome,
} from '../domain/sync-contract';

// PENDIENTE (FVL): forma del error de validación; hoy solo se lee `message` si es texto.
// Solo queda como diagnóstico en la entrada fallida: nunca decide nada ni se muestra al usuario.
const messageOf = (data: unknown): string | null =>
  typeof data === 'object' && data !== null && 'message' in data && typeof data.message === 'string'
    ? data.message
    : null;

const toOutcome = (error: unknown): SendOutcome => {
  if (!isAxiosError(error)) {
    return { kind: 'transient', reason: 'unexpected-error' };
  }
  // Sin respuesta: sin red o tiempo agotado. Reenviar es seguro por la llave de idempotencia.
  if (!error.response) {
    return { kind: 'network' };
  }
  const { status, data } = error.response;
  switch (classifyHttpFailure(status)) {
    case 'unauthorized':
      return { kind: 'unauthorized' };
    case 'conflict':
      return { kind: 'conflict', server: data };
    case 'rejected':
      return { kind: 'rejected', reason: describeFailure(status, messageOf(data)) };
    case 'transient':
      return { kind: 'transient', reason: describeFailure(status, null) };
  }
};

export const createHttpOutboxTransport = (getClient: () => AxiosInstance): OutboxTransport => ({
  send: async (request, idempotencyKey) => {
    try {
      const response = await getClient().request({
        method: request.method,
        url: request.path,
        data: request.body,
        headers: { [IDEMPOTENCY_HEADER]: idempotencyKey },
      });
      return { kind: 'sent', body: response.data };
    } catch (error) {
      return toOutcome(error);
    }
  },
});
