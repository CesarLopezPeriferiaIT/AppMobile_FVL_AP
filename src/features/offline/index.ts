/**
 * Public surface of the offline feature (local database, outbox and sync
 * engine); other features import only from here.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export type { ConflictResolver } from './application/conflict-resolver';
export type { EnqueueOutboxInput } from './application/enqueue-outbox';
export type { EntitySyncHandler, OutboxRequest } from './application/entity-sync-handler';
export type { OutboxCycleResult } from './application/process-outbox';
export type { OutboxTransport } from './application/outbox-transport';
export type { OutboxEntry, OutboxOperation, OutboxStatus } from './domain/outbox-entry';
export { createHttpOutboxTransport } from './infrastructure/http-outbox-transport';
export {
  getOfflineServices,
  type OfflineServices,
  type OutboxSyncContext,
} from './infrastructure/offline-services';
export { OutboxStatusPanel } from './presentation/outbox-status-panel';
export { useOutboxStatus } from './presentation/use-outbox-status';
