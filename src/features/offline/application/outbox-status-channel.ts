/**
 * Publish/subscribe channel for the outbox status (pending, sending, failed),
 * like the sync status channel, plus the last value for screens mounting late.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { EMPTY_OUTBOX_STATUS, type OutboxStatus } from '../domain/outbox-entry';

export type OutboxStatusListener = (status: OutboxStatus) => void;

export type OutboxStatusChannel = {
  readonly publish: (status: OutboxStatus) => void;
  readonly subscribe: (listener: OutboxStatusListener) => () => void;
  readonly current: () => OutboxStatus;
};

export const createOutboxStatusChannel = (): OutboxStatusChannel => {
  const listeners = new Set<OutboxStatusListener>();
  let last = EMPTY_OUTBOX_STATUS;
  return {
    publish: (status) => {
      last = status;
      listeners.forEach((listener) => listener(status));
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    current: () => last,
  };
};
