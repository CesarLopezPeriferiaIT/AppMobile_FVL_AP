/**
 * Contract each feature implements to send its entity to the backend: it only
 * declares the entity name and how an outbox entry becomes an HTTP request.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { OutboxEntry } from '../domain/outbox-entry';

export type OutboxRequest = {
  readonly method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  // Relativa a la URL base del backend, p. ej. `/patients`.
  readonly path: string;
  readonly body?: unknown;
};

export type EntitySyncHandler = {
  readonly entity: string;
  // Puede lanzar si el payload guardado no es válido; la entrada pasa a 'failed'.
  readonly toRequest: (entry: OutboxEntry) => OutboxRequest;
  // Si el conflicto se resuelve a favor del servidor, el feature actualiza aquí su copia local.
  readonly applyServerVersion?: (entry: OutboxEntry, server: unknown) => Promise<void>;
};
