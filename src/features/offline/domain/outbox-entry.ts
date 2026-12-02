/**
 * Shape of a change waiting in the outbox to reach the server, and the
 * aggregated status shown to the user. Independent of any business entity.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export const OUTBOX_OPERATIONS = ['create', 'update', 'delete'] as const;

export type OutboxOperation = (typeof OUTBOX_OPERATIONS)[number];

export const OUTBOX_ENTRY_STATUSES = ['pending', 'sending', 'failed'] as const;

export type OutboxEntryStatus = (typeof OUTBOX_ENTRY_STATUSES)[number];

export type OutboxEntry = {
  readonly id: string;
  readonly entity: string;
  readonly operation: OutboxOperation;
  readonly payload: unknown;
  readonly idempotencyKey: string;
  readonly status: OutboxEntryStatus;
  readonly attempts: number;
  readonly lastError: string | null;
  readonly createdAt: number;
  readonly nextAttemptAt: number;
};

export type OutboxStatus = {
  readonly pending: number;
  readonly sending: number;
  readonly failed: number;
  readonly isSyncing: boolean;
};

export const EMPTY_OUTBOX_STATUS: OutboxStatus = {
  pending: 0,
  sending: 0,
  failed: 0,
  isSyncing: false,
};

export const isOutboxOperation = (value: unknown): value is OutboxOperation =>
  OUTBOX_OPERATIONS.some((operation) => operation === value);

export const isOutboxEntryStatus = (value: unknown): value is OutboxEntryStatus =>
  OUTBOX_ENTRY_STATUSES.some((status) => status === value);
