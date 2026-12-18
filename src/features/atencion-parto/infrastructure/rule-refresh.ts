/**
 * Actualización del motor de reglas después del login: una consulta a Reglas Clínicas (que lo lee de la
 * BD) tras cada login exitoso (correo y código, o PIN) y solo con conexión. Lo descargado queda como
 * versión activa en SQLite; sin conexión o ante un fallo, la app sigue con la versión que ya tenía.
 * Las pantallas de AP no consultan el motor: usan la versión activa local. La app no trae reglas
 * empaquetadas: sin ninguna descargada, AP la descarga al abrirse o queda bloqueada.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import Constants from 'expo-constants';

import { getAuthServices } from '../../authentication/infrastructure/auth-services';
import { authenticationSessionState } from '../../authentication/session-state';
import { refreshRulePackage } from './resource-repository';
import { getResourceTrustPolicy } from './resource-trust-policy';
import { createSqliteRulePackageStore } from './rule-package-store';
import { activateRulePackage, EVALUATOR_VERSION, registerRulePackage } from './rules-adapter';

type SessionResult = Awaited<ReturnType<ReturnType<typeof getAuthServices>['loadApSession']>>;

export type RuleRefreshDeps = {
  readonly loadApSession: () => Promise<SessionResult>;
  readonly refresh: (siteId: string) => Promise<unknown>;
};

export function createRuleRefreshOnLogin(deps: RuleRefreshDeps) {
  let pending: Promise<void> | null = null;
  const run = (): Promise<void> => {
    pending = (async () => {
      const session = await deps.loadApSession();
      if (session.kind !== 'authorized' && session.kind !== 'scope-changed') return;
      await deps.refresh(session.context.siteId);
    })()
      .catch(() => undefined)
      .finally(() => {
        pending = null;
      });
    return pending;
  };
  return {
    onAuthChange(current: { status: string }, previous: { status: string }) {
      if (current.status === 'authenticated' && previous.status !== 'authenticated') void run();
    },
    /** Espera la consulta en curso, para abrir AP ya con la versión recién descargada. */
    settled: (): Promise<void> => pending ?? Promise.resolve(),
  };
}

export const rulePackageDeps = {
  store: createSqliteRulePackageStore(),
  evaluatorVersion: EVALUATOR_VERSION,
  register: registerRulePackage,
  activate: activateRulePackage,
};

export const ruleRefresh = createRuleRefreshOnLogin({
  loadApSession: () => getAuthServices().loadApSession(),
  refresh: (siteId) =>
    refreshRulePackage(
      getAuthServices().httpClient,
      siteId,
      getResourceTrustPolicy(),
      process.env.EXPO_PUBLIC_AP_RESOURCE_TRUSTED_KEYS_JSON,
      Constants.expoConfig?.version ?? '1.0.0',
      rulePackageDeps,
    ),
});

/** Escucha los cambios de sesión; devuelve la función para dejar de escuchar. */
export const subscribeRuleRefreshOnLogin = (): (() => void) =>
  authenticationSessionState.subscribe((current, previous) =>
    ruleRefresh.onAuthChange(current, previous),
  );
