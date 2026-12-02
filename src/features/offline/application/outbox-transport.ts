/**
 * Contract for delivering one outbox request. It never throws: every answer is
 * returned already classified, so the sync engine only decides what to do.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { SendOutcome } from '../domain/sync-contract';
import type { OutboxRequest } from './entity-sync-handler';

export type OutboxTransport = {
  readonly send: (request: OutboxRequest, idempotencyKey: string) => Promise<SendOutcome>;
};
