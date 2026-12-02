/**
 * Decides and publishes the first screen at launch, then checks the server session and
 * keeps forwarding sync and session events to the store.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { useEffect } from 'react';

import { isConfigurationError } from '../../../../core/config/environment';
import type { SyncStatus } from '../../domain/auth-types';
import type { BootstrapState } from '../../application/bootstrap-session';
import { getAuthServices, type AuthServices } from '../../infrastructure/auth-services';
import { useAuthStore } from '../auth-store';

type BootstrapResult =
  | {
      readonly kind: 'ready';
      readonly state: BootstrapState;
      readonly services: AuthServices | null;
    }
  | { readonly kind: 'misconfigured'; readonly variable: string };

const UNAUTHENTICATED: BootstrapState = { status: 'unauthenticated', user: null };

const bootstrap = async (): Promise<BootstrapResult> => {
  try {
    const services = getAuthServices();
    return { kind: 'ready', state: await services.bootstrap(), services };
  } catch (error) {
    // Cualquier otro fallo al arrancar conserva el comportamiento previo: ir al login.
    return isConfigurationError(error)
      ? { kind: 'misconfigured', variable: error.variable }
      : { kind: 'ready', state: UNAUTHENTICATED, services: null };
  }
};

const checkSync = async (services: AuthServices): Promise<SyncStatus> => {
  try {
    return await services.checkSync();
  } catch {
    return 'reauth-required';
  }
};

export const useAuthBootstrap = (): void => {
  const setStatus = useAuthStore((state) => state.setStatus);
  const setUser = useAuthStore((state) => state.setUser);
  const setSyncStatus = useAuthStore((state) => state.setSyncStatus);
  const setMisconfigured = useAuthStore((state) => state.setMisconfigured);
  const openLogin = useAuthStore((state) => state.openLogin);

  useEffect(() => {
    let active = true;
    let unsubscribe: () => void = () => undefined;
    void bootstrap().then(async (result) => {
      if (!active) {
        return;
      }
      if (result.kind === 'misconfigured') {
        setMisconfigured(result.variable);
        return;
      }
      setUser(result.state.user);
      setStatus(result.state.status);
      unsubscribe =
        result.services?.subscribeSyncStatus((event) =>
          event === 'session-closed'
            ? openLogin({ reason: 'session-invalid' })
            : setSyncStatus(event),
        ) ?? unsubscribe;
      // En segundo plano y después del arranque (que borra la llave de otra instalación): sin red no
      // bloquea nada, porque el login vuelve a intentarlo antes de llamar al servidor.
      result.services?.ensureInstallation().catch(() => undefined);
      if (result.services && result.state.status === 'locked') {
        const syncStatus = await checkSync(result.services);
        if (active) {
          setSyncStatus(syncStatus);
        }
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [setStatus, setUser, setSyncStatus, setMisconfigured, openLogin]);
};
