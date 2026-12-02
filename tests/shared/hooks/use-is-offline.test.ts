/**
 * Tests for the offline detection: only an explicit false counts, and it
 * follows the system network events without polling.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { act, renderHook } from '@testing-library/react-native';

import { isOfflineState, useIsOffline } from '../../../src/shared/hooks/use-is-offline';

type Listener = (state: { isConnected?: boolean; isInternetReachable?: boolean }) => void;

const mockNetwork: { listener: Listener | null; getState: jest.Mock; removed: jest.Mock } = {
  listener: null,
  getState: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
  removed: jest.fn(),
};

jest.mock('expo-network', () => ({
  ...jest.requireActual<object>('expo-network'),
  getNetworkStateAsync: () => mockNetwork.getState(),
  addNetworkStateListener: (listener: Listener) => {
    mockNetwork.listener = listener;
    return { remove: mockNetwork.removed };
  },
}));

describe('isOfflineState', () => {
  it.each([
    [{ isConnected: false, isInternetReachable: false }, true],
    [{ isConnected: false }, true],
    [{ isConnected: true, isInternetReachable: false }, true],
    [{ isConnected: true, isInternetReachable: true }, false],
    [{ isConnected: true }, false],
    [{}, false],
    [undefined, false],
    [null, false],
  ])('treats %p as offline: %s', (state, expected) => {
    expect(isOfflineState(state)).toBe(expected);
  });
});

describe('useIsOffline', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockNetwork.getState.mockClear();
    mockNetwork.removed.mockClear();
  });
  afterEach(() => jest.useRealTimers());

  it('follows the network events and never polls', async () => {
    const { result, unmount } = await renderHook(() => useIsOffline());
    await act(async () => undefined);
    expect(result.current).toBe(false);

    await act(async () => mockNetwork.listener?.({ isConnected: false }));
    expect(result.current).toBe(true);

    await act(async () => mockNetwork.listener?.({ isConnected: true, isInternetReachable: true }));
    expect(result.current).toBe(false);

    await act(async () => jest.advanceTimersByTimeAsync(60_000));
    expect(mockNetwork.getState).toHaveBeenCalledTimes(1);
    await unmount();
    expect(mockNetwork.removed).toHaveBeenCalledTimes(1);
  });

  it('starts offline when the first reading says so, and ignores a failed reading', async () => {
    mockNetwork.getState.mockResolvedValueOnce({ isConnected: false });
    const offline = await renderHook(() => useIsOffline());
    await act(async () => undefined);
    expect(offline.result.current).toBe(true);

    mockNetwork.getState.mockRejectedValueOnce(new Error('unavailable'));
    const unknown = await renderHook(() => useIsOffline());
    await act(async () => undefined);
    expect(unknown.result.current).toBe(false);
  });

  it('ignores a reading that arrives after unmounting', async () => {
    let resolve: (value: { isConnected: boolean }) => void = () => undefined;
    mockNetwork.getState.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const { result, unmount } = await renderHook(() => useIsOffline());
    await unmount();
    await act(async () => resolve({ isConnected: false }));
    expect(result.current).toBe(false);
  });
});
