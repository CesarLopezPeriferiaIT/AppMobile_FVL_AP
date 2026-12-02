/**
 * Voluntary sign out. When there is local work not synced yet it asks for a
 * confirmation through `confirmPending` before erasing anything. If the device
 * cannot erase the session, the app stays where it is and explains it, so the
 * user can retry instead of believing they signed out.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { useCallback, useState } from 'react';

import { getAuthServices } from '../../infrastructure/auth-services';
import { LOGOUT_FAILED_MESSAGE } from '../auth-messages';
import { useAuthStore } from '../auth-store';

export type ConfirmPendingSync = (pendingItems: number) => Promise<boolean>;

export type LogoutController = {
  readonly logout: () => Promise<void>;
  readonly errorMessage: string | null;
  readonly isSigningOut: boolean;
};

export const useLogout = (confirmPending: ConfirmPendingSync): LogoutController => {
  const resetSession = useAuthStore((state) => state.resetSession);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const logout = useCallback(async (): Promise<void> => {
    setErrorMessage(null);
    setIsSigningOut(true);
    try {
      const services = getAuthServices();
      const first = await services.signOut();
      if (first.kind === 'pending-sync') {
        if (!(await confirmPending(first.pendingItems))) {
          return;
        }
        await services.signOut({ force: true });
      }
      resetSession();
    } catch {
      setErrorMessage(LOGOUT_FAILED_MESSAGE);
    } finally {
      setIsSigningOut(false);
    }
  }, [confirmPending, resetSession]);

  return { logout, errorMessage, isSigningOut };
};
