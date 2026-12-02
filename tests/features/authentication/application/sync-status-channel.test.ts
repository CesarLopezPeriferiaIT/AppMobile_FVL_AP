/**
 * Tests for the sync status channel.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createSyncStatusChannel } from '../../../../src/features/authentication/application/sync-status-channel';

describe('createSyncStatusChannel', () => {
  it('delivers each status to every subscriber until it unsubscribes', () => {
    const channel = createSyncStatusChannel();
    const first = jest.fn();
    const second = jest.fn();
    const unsubscribeFirst = channel.subscribe(first);
    channel.subscribe(second);

    channel.publish('reauth-required');
    unsubscribeFirst();
    channel.publish('sync-ok');

    expect(first.mock.calls).toEqual([['reauth-required']]);
    expect(second.mock.calls).toEqual([['reauth-required'], ['sync-ok']]);
  });
});
