/**
 * Tests for the outbox status channel.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createOutboxStatusChannel } from '../../../../src/features/offline/application/outbox-status-channel';
import { EMPTY_OUTBOX_STATUS } from '../../../../src/features/offline/domain/outbox-entry';

describe('createOutboxStatusChannel', () => {
  it('remembers the last status and notifies subscribers until they leave', () => {
    const channel = createOutboxStatusChannel();
    expect(channel.current()).toEqual(EMPTY_OUTBOX_STATUS);
    const listener = jest.fn();
    const unsubscribe = channel.subscribe(listener);
    const status = { pending: 2, sending: 0, failed: 1, isSyncing: false };
    channel.publish(status);
    expect(listener).toHaveBeenCalledWith(status);
    expect(channel.current()).toEqual(status);
    unsubscribe();
    channel.publish(EMPTY_OUTBOX_STATUS);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
