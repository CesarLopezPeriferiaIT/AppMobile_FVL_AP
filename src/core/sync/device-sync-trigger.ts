/**
 * Sync trigger fed by the device: expo-network reports when the connection
 * comes back and React Native AppState reports the return to the foreground.
 * The listeners are injected so tests can drive them with doubles.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { addNetworkStateListener, getNetworkStateAsync } from 'expo-network';
import { AppState, type AppStateStatus } from 'react-native';

import type { SyncTriggerSource } from './sync-trigger';

type Subscription = { readonly remove: () => void };

export type NetworkSnapshot = {
  readonly isConnected?: boolean;
  readonly isInternetReachable?: boolean;
};

export type DeviceSyncTriggerDeps = {
  readonly currentNetwork?: () => Promise<NetworkSnapshot>;
  readonly onNetworkChange: (listener: (state: NetworkSnapshot) => void) => Subscription;
  readonly onAppStateChange: (listener: (state: AppStateStatus) => void) => Subscription;
};

const DEVICE_LISTENERS: DeviceSyncTriggerDeps = {
  currentNetwork: getNetworkStateAsync,
  onNetworkChange: (listener) => addNetworkStateListener(listener),
  onAppStateChange: (listener) => AppState.addEventListener('change', listener),
};

// isInternetReachable puede llegar indefinido mientras el sistema lo averigua: solo false cuenta como sin internet.
const isOnline = ({ isConnected, isInternetReachable }: NetworkSnapshot): boolean =>
  isConnected === true && isInternetReachable !== false;

export const createDeviceSyncTriggerSource = (
  deps: DeviceSyncTriggerDeps = DEVICE_LISTENERS,
): SyncTriggerSource => ({
  subscribe: (listener) => {
    let wasOnline: boolean | null = null;
    let previousAppState: AppStateStatus | null = null;
    let subscribed = true;
    const network = deps.onNetworkChange((state) => {
      const online = isOnline(state);
      if (online && wasOnline === false) {
        listener('network-restored');
      }
      wasOnline = online;
    });
    void deps
      .currentNetwork?.()
      .then((state) => {
        if (subscribed && wasOnline === null) wasOnline = isOnline(state);
      })
      .catch(() => undefined);
    const app = deps.onAppStateChange((state) => {
      if (state === 'active' && previousAppState !== null && previousAppState !== 'active') {
        listener('app-foreground');
      }
      previousAppState = state;
    });
    return () => {
      subscribed = false;
      network.remove();
      app.remove();
    };
  },
});
