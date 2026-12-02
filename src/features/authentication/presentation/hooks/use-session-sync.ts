/**
 * Keeps the server in sync without user action: when the network comes back or
 * the app returns to the foreground it renews the session if needed (which
 * also clears the reauthentication notice) and then sends the outbox. Both
 * share the same trigger, so the outbox never adds its own listeners.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { useEffect } from 'react';

import { getAuthServices, type AuthServices } from '../../infrastructure/auth-services';
import { useAuthStore } from '../auth-store';

const servicesOrNull = (): AuthServices | null => {
  try {
    return getAuthServices();
  } catch {
    // Con configuración inválida no hay sesión que renovar; la pantalla de error ya lo explica.
    return null;
  }
};

export const useSessionSync = (): void => {
  useEffect(() => {
    const services = servicesOrNull();
    if (!services) {
      return undefined;
    }
    return services.onSyncTrigger(async () => {
      // Primero la sesión: así la cola sale con un token renovado y no con uno a punto de vencer.
      await services.syncSession(useAuthStore.getState().syncStatus);
      await services.syncOutbox();
    });
  }, []);
};
