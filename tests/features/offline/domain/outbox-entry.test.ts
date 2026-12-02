/**
 * Tests for the outbox value guards.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  EMPTY_OUTBOX_STATUS,
  isOutboxEntryStatus,
  isOutboxOperation,
} from '../../../../src/features/offline/domain/outbox-entry';

describe('outbox guards', () => {
  it('accepts only the known operations and statuses', () => {
    expect(['create', 'update', 'delete'].every(isOutboxOperation)).toBe(true);
    expect(isOutboxOperation('upsert')).toBe(false);
    expect(['pending', 'sending', 'failed'].every(isOutboxEntryStatus)).toBe(true);
    expect(isOutboxEntryStatus('sent')).toBe(false);
  });

  it('starts empty and not syncing', () => {
    expect(EMPTY_OUTBOX_STATUS).toEqual({ pending: 0, sending: 0, failed: 0, isSyncing: false });
  });
});
