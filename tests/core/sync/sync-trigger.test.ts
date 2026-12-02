/**
 * Tests for the throttled sync trigger: one run per event, never two at once,
 * a minimum interval between attempts, and failures that do not stop it.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  startThrottledSync,
  SYNC_TRIGGER_MIN_INTERVAL_MS,
  type SyncTriggerListener,
  type SyncTriggerSource,
} from '../../../src/core/sync/sync-trigger';

const manualSource = () => {
  let emit: SyncTriggerListener = () => undefined;
  const unsubscribe = jest.fn();
  const source: SyncTriggerSource = {
    subscribe: (listener) => {
      emit = listener;
      return unsubscribe;
    },
  };
  return { source, emit: (...args: Parameters<SyncTriggerListener>) => emit(...args), unsubscribe };
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('startThrottledSync', () => {
  it('runs the task once per event with the reason', async () => {
    const { source, emit } = manualSource();
    const run = jest.fn(async () => undefined);
    startThrottledSync({ source, run, now: () => 0 });
    emit('network-restored');
    await flush();
    expect(run).toHaveBeenCalledWith('network-restored');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('ignores events inside the minimum interval and runs again after it', async () => {
    const { source, emit } = manualSource();
    const run = jest.fn(async () => undefined);
    let clock = 0;
    startThrottledSync({ source, run, now: () => clock });
    emit('app-foreground');
    await flush();
    clock = SYNC_TRIGGER_MIN_INTERVAL_MS - 1;
    emit('network-restored');
    await flush();
    expect(run).toHaveBeenCalledTimes(1);
    clock = SYNC_TRIGGER_MIN_INTERVAL_MS;
    emit('network-restored');
    await flush();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('never runs twice at the same time', async () => {
    const { source, emit } = manualSource();
    let finish: () => void = () => undefined;
    const run = jest.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    startThrottledSync({ source, run, now: () => 0, minIntervalMs: 0 });
    emit('network-restored');
    emit('app-foreground');
    expect(run).toHaveBeenCalledTimes(1);
    finish();
    await flush();
    emit('app-foreground');
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('keeps working after a failed run', async () => {
    const { source, emit } = manualSource();
    const run = jest
      .fn<Promise<void>, []>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(undefined);
    startThrottledSync({ source, run, now: () => 0, minIntervalMs: 0 });
    emit('network-restored');
    await flush();
    emit('network-restored');
    await flush();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('returns the unsubscribe function of the source', () => {
    const { source, unsubscribe } = manualSource();
    startThrottledSync({ source, run: async () => undefined, now: () => 0 })();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
