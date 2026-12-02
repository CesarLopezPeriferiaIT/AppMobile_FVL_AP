/**
 * Single place where features register how their entities reach the backend.
 * Empty until the first feature with offline data exists: an entry of an
 * unregistered entity is kept as 'failed' (no-handler), never lost.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { EntitySyncHandler } from '../application/entity-sync-handler';

export const ENTITY_SYNC_HANDLERS: readonly EntitySyncHandler[] = [];
