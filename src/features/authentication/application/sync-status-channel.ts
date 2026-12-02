/**
 * Tiny publish/subscribe channel for the sync status, so the network layer can
 * report 'reauth-required' or 'sync-ok' without knowing about the UI.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { SyncStatus } from '../domain/auth-types';

export type SyncEvent = SyncStatus | 'session-closed';

export type SyncStatusListener = (status: SyncEvent) => void;

export type SyncStatusChannel = {
  readonly publish: (status: SyncEvent) => void;
  readonly subscribe: (listener: SyncStatusListener) => () => void;
};

export const createSyncStatusChannel = (): SyncStatusChannel => {
  const listeners = new Set<SyncStatusListener>();
  return {
    publish: (status) => listeners.forEach((listener) => listener(status)),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};
