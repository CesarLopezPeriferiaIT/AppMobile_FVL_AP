/**
 * Locks the app again when it comes back from the background after the time
 * set in LOCK_AFTER_BACKGROUND_MS. With null (the current value) it does nothing.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { LOCK_AFTER_BACKGROUND_MS } from '../../domain/security-policy';
import { shouldLockAfterBackground } from '../../domain/session-rules';
import { useAuthStore } from '../auth-store';

export const useBackgroundLock = (
  lockAfterBackgroundMs: number | null = LOCK_AFTER_BACKGROUND_MS,
  now: () => number = Date.now,
): void => {
  const backgroundedAt = useRef<number | null>(null);

  useEffect(() => {
    if (lockAfterBackgroundMs === null) {
      return undefined;
    }
    const subscription = AppState.addEventListener('change', (next: AppStateStatus) => {
      if (next === 'background') {
        backgroundedAt.current = now();
        return;
      }
      if (next !== 'active') {
        return;
      }
      const { status, setStatus } = useAuthStore.getState();
      if (
        status === 'authenticated' &&
        shouldLockAfterBackground(backgroundedAt.current, now(), lockAfterBackgroundMs)
      ) {
        setStatus('locked');
      }
      backgroundedAt.current = null;
    });
    return () => subscription.remove();
  }, [lockAfterBackgroundMs, now]);
};
