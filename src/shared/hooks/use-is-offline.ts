/**
 * Tells whether the device is offline, from the system network events
 * (no polling). It stays false until the system reports the state.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { addNetworkStateListener, getNetworkStateAsync, type NetworkState } from 'expo-network';
import { useEffect, useState } from 'react';

type NetworkSnapshot = Pick<NetworkState, 'isConnected' | 'isInternetReachable'>;

// Mientras el sistema averigua el estado llegan valores indefinidos: solo un false explícito cuenta.
export const isOfflineState = (state: NetworkSnapshot | null | undefined): boolean =>
  state?.isConnected === false || state?.isInternetReachable === false;

export const useIsOffline = (): boolean => {
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    let active = true;
    const subscription = addNetworkStateListener((state) => setIsOffline(isOfflineState(state)));
    // Lectura inicial única; si falla, el siguiente evento del sistema corrige el estado.
    getNetworkStateAsync()
      .then((state) => {
        if (active) {
          setIsOffline(isOfflineState(state));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return isOffline;
};
