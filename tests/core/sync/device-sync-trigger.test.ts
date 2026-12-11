/**
 * Tests for the device sync trigger with doubles of expo-network and AppState:
 * only a real reconnection or a real return to the foreground fires it.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { AppStateStatus } from 'react-native';

import {
  createDeviceSyncTriggerSource,
  type NetworkSnapshot,
} from '../../../src/core/sync/device-sync-trigger';

jest.mock('expo-network', () => ({ addNetworkStateListener: jest.fn() }));

const setup = (currentNetwork?: () => Promise<NetworkSnapshot>) => {
  let network: (state: NetworkSnapshot) => void = () => undefined;
  let appState: (state: AppStateStatus) => void = () => undefined;
  const removeNetwork = jest.fn();
  const removeApp = jest.fn();
  const source = createDeviceSyncTriggerSource({
    currentNetwork,
    onNetworkChange: (listener) => {
      network = listener;
      return { remove: removeNetwork };
    },
    onAppStateChange: (listener) => {
      appState = listener;
      return { remove: removeApp };
    },
  });
  const listener = jest.fn();
  const unsubscribe = source.subscribe(listener);
  return {
    listener,
    unsubscribe,
    removeNetwork,
    removeApp,
    network: (state: NetworkSnapshot) => network(state),
    appState: (state: AppStateStatus) => appState(state),
  };
};

describe('createDeviceSyncTriggerSource', () => {
  it('retries on the first online event when opened while already offline', async () => {
    const s = setup(async () => ({ isConnected: false }));
    await Promise.resolve();
    s.network({ isConnected: true, isInternetReachable: true });
    expect(s.listener).toHaveBeenCalledTimes(1);
    expect(s.listener).toHaveBeenCalledWith('network-restored');
    s.unsubscribe();
  });

  it('fires network-restored only when going from offline to online', () => {
    const s = setup();
    s.network({ isConnected: true, isInternetReachable: true });
    expect(s.listener).not.toHaveBeenCalled();
    s.network({ isConnected: false });
    s.network({ isConnected: true, isInternetReachable: true });
    expect(s.listener).toHaveBeenCalledWith('network-restored');
    s.network({ isConnected: true, isInternetReachable: true });
    expect(s.listener).toHaveBeenCalledTimes(1);
  });

  it('treats connected without internet as offline and unknown reachability as online', () => {
    const s = setup();
    s.network({ isConnected: true, isInternetReachable: false });
    s.network({ isConnected: true });
    expect(s.listener).toHaveBeenCalledWith('network-restored');
  });

  it('fires app-foreground when coming back from background or inactive', () => {
    const s = setup();
    s.appState('active');
    expect(s.listener).not.toHaveBeenCalled();
    s.appState('background');
    s.appState('active');
    s.appState('inactive');
    s.appState('active');
    expect(s.listener.mock.calls).toEqual([['app-foreground'], ['app-foreground']]);
  });

  it('removes both device listeners on unsubscribe', () => {
    const s = setup();
    s.unsubscribe();
    expect(s.removeNetwork).toHaveBeenCalled();
    expect(s.removeApp).toHaveBeenCalled();
  });

  it('uses expo-network and AppState by default', () => {
    const { addNetworkStateListener } = jest.requireMock<{
      addNetworkStateListener: jest.Mock;
    }>('expo-network');
    addNetworkStateListener.mockReturnValue({ remove: jest.fn() });
    const unsubscribe = createDeviceSyncTriggerSource().subscribe(jest.fn());
    expect(addNetworkStateListener).toHaveBeenCalled();
    unsubscribe();
  });
});
