/**
 * Composition of the visit services for the authenticated session.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { activeParameters } from './active-parameters';
import { settleParameters } from './parameter-copy';
import { advanceIntrapartum, type IntrapartumAction } from '../application/intrapartum';
import { advanceLabor, type LaborAction } from '../application/partogram';
import { digestStringAsync, CryptoDigestAlgorithm, randomUUID } from 'expo-crypto';
import Constants from 'expo-constants';

import { getEnvironment } from '../../../core/config/environment';
import { secureStorage } from '../../../core/storage/secure-storage';
import { createInstallationKeyStore } from '../../../core/security/installation-key-store';
import { getAuthServices } from '../../authentication/infrastructure/auth-services';
import type { ApSessionContext } from '../../authentication/infrastructure/ap-session-client';
import { authenticationSessionState } from '../../authentication/session-state';
import {
  createDatabaseKeyStore,
  isValidDatabaseKey,
} from '../../offline/infrastructure/database-key-store';
import { expoSqliteDriver } from '../../offline/infrastructure/expo-sqlite-driver';
import { runMigrations } from '../../offline/infrastructure/migrations';
import type { VisitResources } from '../application/ports';
import { saveVisitStep } from '../application/save-visit-step';
import {
  closeVisitLocally,
  confirmVisitContinues,
  markVisitClosePending,
  returnToHemorrhageProtocol,
  type VisitClosure,
} from '../application/visit-lifecycle';
import type { ScreenId, Visit } from '../domain/visit';
import { visitMigrations } from './migrations';
import {
  loadCurrentResources,
  loadModuleManifest,
  loadModuleArtifact,
} from './resource-repository';
import { getResourceTrustPolicy } from './resource-trust-policy';
import { createRulesAdapter } from './rules-adapter';
import { rulePackageDeps, ruleRefresh } from './rule-refresh';
import {
  createVisitRepository,
  importLegacyVisitPartition,
  runVisitDatabaseTask,
} from './sqlite-visit-repository';
import { createProtectedVisitSync, type VisitSyncBinding } from './ap-sync-transport';
import {
  getSyncProtectionProfile,
  protectDeviceOperation,
  protectPlainOperation,
} from './sync-protection';
import { verifyOfflinePermit } from './offline-permit';
import { createDeviceSyncTriggerSource } from '../../../core/sync/device-sync-trigger';
import { prepareOfflineModules } from '../application/sync-offline-modules';
import { usableModuleBundle, type OfflineModuleBundle } from '../domain/offline-module';

type ScopedSync = VisitSyncBinding & {
  readonly revalidate: () => Promise<void>;
  readonly isScopeCurrent: () => boolean;
};

const scopedAttempts = new Map<string, Promise<void>>();
const sendingVisits = new Map<string, string>();
const scopedListeners = new Map<string, Set<() => void>>();
const notifyDelivery = (scope: string) => {
  for (const listener of scopedListeners.get(scope) ?? []) listener();
};

export type AuthorizedSyncBinder = NonNullable<PreparationDeps['bindSync']>;
let authorizedSyncBinder: AuthorizedSyncBinder | undefined;

// Called by the composition root that supplies the approved D-02 transport.
export function configureApSyncBinding(binder: AuthorizedSyncBinder | undefined) {
  authorizedSyncBinder = binder;
}

export async function openVisitServices(
  context: ApSessionContext,
  resources: VisitResources,
  currentSubject: () => string | null,
  syncBinding?: ScopedSync,
) {
  // Una visita termina con el paquete de reglas con que empezó; las nuevas usan el vigente.
  const evaluatorFor = (visit: Visit): VisitResources =>
    visit.ruleSetId === resources.ruleSetId
      ? resources
      : createRulesAdapter(visit.ruleSetId, () => new Date().toISOString());
  const owner = currentSubject();
  if (owner !== context.subject) throw new Error('AUTH_REQUIRED');
  const scope = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    JSON.stringify([getEnvironment().appEnvironment, context.subject]),
  );
  const name = `ap-${scope}.db`;
  const keyName = `fvl.ap.${scope}.key`;
  const legacyScope = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    JSON.stringify([getEnvironment().appEnvironment, context.subject, context.siteId]),
  );
  const legacyName = `ap-${legacyScope}.db`;
  const legacyKeyName = `fvl.ap.${legacyScope}.key`;
  const database = await runVisitDatabaseTask(name, async () => {
    const storedKey = await secureStorage.getItem(keyName);
    if ((await expoSqliteDriver.exists(name)) && (!storedKey || !isValidDatabaseKey(storedKey))) {
      throw new Error('PARTITION_KEY_UNAVAILABLE');
    }
    const keyStore = createDatabaseKeyStore({
      getItem: () => secureStorage.getItem(keyName),
      setItem: (_, value) => secureStorage.setItem(keyName, value),
      deleteItem: () => secureStorage.deleteItem(keyName),
    });
    const db = await expoSqliteDriver.open(name);
    try {
      const cipher = await db.first<{ cipher_version: string }>('PRAGMA cipher_version');
      if (!cipher?.cipher_version) throw new Error('CIPHER_UNAVAILABLE');
      const key = await keyStore.loadOrCreate();
      await db.exec(`PRAGMA key = "x'${key}'"`);
      await db.exec('PRAGMA foreign_keys = ON');
      await runMigrations(db, visitMigrations, Date.now);
      if (legacyName !== name && (await expoSqliteDriver.exists(legacyName))) {
        const legacyKey = await secureStorage.getItem(legacyKeyName);
        if (!legacyKey || !isValidDatabaseKey(legacyKey))
          throw new Error('LEGACY_PARTITION_KEY_UNAVAILABLE');
        const legacyDb = await expoSqliteDriver.open(legacyName);
        try {
          const legacyCipher = await legacyDb.first<{ cipher_version: string }>(
            'PRAGMA cipher_version',
          );
          if (!legacyCipher?.cipher_version) throw new Error('CIPHER_UNAVAILABLE');
          await legacyDb.exec(`PRAGMA key = "x'${legacyKey}'"`);
          await legacyDb.exec('PRAGMA foreign_keys = ON');
          await runMigrations(legacyDb, visitMigrations, Date.now);
          await importLegacyVisitPartition(legacyDb, db, legacyName, new Date().toISOString());
        } finally {
          await legacyDb.close();
        }
      }
      if (currentSubject() !== owner) throw new Error('AUTH_REQUIRED');
    } catch (error) {
      await db.close();
      throw error;
    }
    return db;
  });
  const repository = createVisitRepository(database, syncBinding?.requiresSnapshot, name);
  try {
    await settleParameters(repository, context.siteId, resources);
  } catch (error) {
    // Sin parámetros clínicos válidos AP no abre: se libera la partición antes de informar.
    await repository.close();
    throw error;
  }
  let active = true;
  const hasAccess = () => active && currentSubject() === owner;
  const requireAccess = () => {
    if (!hasAccess()) throw new Error('AUTH_REQUIRED');
  };
  const requireOwnedVisit = (visit: Visit) => {
    requireAccess();
    if (visit.subject !== context.subject) {
      throw new Error('FORBIDDEN');
    }
  };
  const sync =
    syncBinding &&
    createProtectedVisitSync({
      ...syncBinding,
      repository,
      authorized: () => hasAccess() && syncBinding.isScopeCurrent(),
      onDeliveryProblem: repository.recordDeliveryProblem,
      onAttempt: (visitId) => {
        if (visitId) sendingVisits.set(scope, visitId);
        else sendingVisits.delete(scope);
        notifyDelivery(scope);
      },
      isConflicted: async (visitId) =>
        (await repository.delivery()).some(
          (row) => row.visitId === visitId && row.state === 'conflict',
        ),
    });
  const deliveryListeners = new Set<() => void>();
  const listeners = scopedListeners.get(scope) ?? new Set<() => void>();
  scopedListeners.set(scope, listeners);
  const notify = () => notifyDelivery(scope);
  const startSync =
    sync && syncBinding
      ? async () => {
          requireAccess();
          const running = scopedAttempts.get(scope);
          if (running) return running.finally(notify);
          const attempt = (async () => {
            await syncBinding.revalidate();
            requireAccess();
            if (!syncBinding.isScopeCurrent()) throw new Error('AP_REAUTH_REQUIRED');
            await sync();
            requireAccess();
          })().finally(() => {
            scopedAttempts.delete(scope);
            notify();
          });
          scopedAttempts.set(scope, attempt);
          notify();
          return attempt;
        }
      : undefined;
  const unsubscribe = startSync
    ? createDeviceSyncTriggerSource().subscribe(() => {
        void startSync().catch(() => undefined);
      })
    : undefined;
  const afterSave = <T>(result: T) => {
    notify();
    if (startSync) void startSync().catch(() => undefined);
    return result;
  };
  if (startSync && syncBinding?.requiresSnapshot) void startSync().catch(() => undefined);
  const modulePolicy = async () => {
    const policy = getResourceTrustPolicy();
    return {
      policy,
      token: await digestStringAsync(
        CryptoDigestAlgorithm.SHA256,
        JSON.stringify([
          policy,
          process.env.EXPO_PUBLIC_AP_RESOURCE_TRUSTED_KEYS_JSON,
          Constants.expoConfig?.version ?? '1.0.0',
        ]),
      ),
    };
  };
  let downloading: Promise<OfflineModuleBundle> | undefined;
  return {
    syncPending: startSync,
    observeDelivery: (listener: () => void) => {
      deliveryListeners.add(listener);
      const shared = scopedListeners.get(scope) ?? listeners;
      scopedListeners.set(scope, shared);
      shared.add(listener);
      return () => {
        deliveryListeners.delete(listener);
        shared.delete(listener);
      };
    },
    delivery: async () => {
      requireAccess();
      const entries = await repository.delivery();
      requireAccess();
      return entries.map((entry) => ({
        ...entry,
        inProgress: entry.remaining > 0 && sendingVisits.get(scope) === entry.visitId,
      }));
    },
    offlineModules: async () => {
      requireAccess();
      const { token } = await modulePolicy();
      const body = await repository.readModuleBundle(context.siteId);
      requireAccess();
      return usableModuleBundle(body, context.scopeHash, token, Date.now());
    },
    downloadModules: () => {
      requireAccess();
      downloading ??= (async () => {
        const { policy, token } = await modulePolicy();
        const auth = getAuthServices();
        const fresh = await auth.loadApSession(context.scopeHash);
        requireAccess();
        if (
          fresh.kind !== 'authorized' ||
          fresh.context.subject !== context.subject ||
          fresh.context.scopeHash !== context.scopeHash ||
          fresh.context.siteId !== context.siteId
        ) {
          if (fresh.kind !== 'unavailable')
            await repository.replaceModuleBundle(context.siteId, '{}');
          throw new Error(
            fresh.kind === 'unavailable' ? 'AP_SESSION_UNAVAILABLE' : 'AP_REAUTH_REQUIRED',
          );
        }
        try {
          const manifest = await loadModuleManifest(
            auth.httpClient,
            context.siteId,
            policy,
            process.env.EXPO_PUBLIC_AP_RESOURCE_TRUSTED_KEYS_JSON,
            Constants.expoConfig?.version ?? '1.0.0',
            Date.now(),
          );
          const bundle = await prepareOfflineModules(
            manifest,
            (item) => loadModuleArtifact(auth.httpClient, context.siteId, item),
            context.scopeHash,
            token,
            Date.now,
          );
          requireAccess();
          await repository.replaceModuleBundle(context.siteId, JSON.stringify(bundle));
          return bundle;
        } catch (error) {
          if (
            hasAccess() &&
            error instanceof Error &&
            [
              'AP_REAUTH_REQUIRED',
              'AP_ACCESS_DENIED',
              'AP_CONTENTS_MISSING',
              'AP_CONTENTS_OUTSIDE_VALIDITY',
            ].includes(error.message)
          ) {
            await repository.replaceModuleBundle(context.siteId, '{}');
          }
          throw error;
        }
      })().finally(() => {
        downloading = undefined;
      });
      return downloading;
    },
    list: () => {
      requireAccess();
      return repository.list();
    },
    get: (id: string) => {
      requireAccess();
      return repository.get(id);
    },
    create: (): Visit => {
      requireAccess();
      const openedAt = new Date().toISOString();
      return {
        id: randomUUID(),
        episodeId: randomUUID(),
        subject: context.subject,
        siteId: context.siteId,
        ruleSetId: resources.ruleSetId,
        openedAt,
        updatedAt: openedAt,
        screen: 'P-01',
        revision: 0,
        fields: {},
        eligible: null,
        completed: false,
        closed: false,
        serverVersion: null,
      };
    },
    save: (visit: Visit, fields: Visit['fields'], screen?: ScreenId, prepareReferral?: boolean) => {
      requireAccess();
      if (visit.subject !== context.subject) throw new Error('FORBIDDEN');
      return saveVisitStep(
        repository,
        evaluatorFor(visit),
        visit,
        fields,
        randomUUID,
        () => new Date().toISOString(),
        screen,
        prepareReferral,
      ).then((result) => {
        if (result.kind === 'saved') afterSave(result);
        return result;
      });
    },
    labor: (visit: Visit, action: LaborAction) => {
      requireOwnedVisit(visit);
      return advanceLabor(repository, visit, action, randomUUID, () =>
        new Date().toISOString(),
      ).then(afterSave);
    },
    intrapartum: (visit: Visit, action: IntrapartumAction) => {
      requireOwnedVisit(visit);
      return advanceIntrapartum(
        repository,
        visit,
        action,
        randomUUID,
        () => new Date().toISOString(),
        activeParameters(),
      ).then(afterSave);
    },
    returnToHemorrhage: (visit: Visit) => {
      requireOwnedVisit(visit);
      return returnToHemorrhageProtocol(repository, visit, randomUUID, () =>
        new Date().toISOString(),
      ).then(afterSave);
    },
    confirmContinues: (visit: Visit) => {
      requireOwnedVisit(visit);
      return confirmVisitContinues(repository, visit, randomUUID, () =>
        new Date().toISOString(),
      ).then(afterSave);
    },
    markClosePending: (visit: Visit) => {
      requireOwnedVisit(visit);
      return markVisitClosePending(repository, visit, randomUUID, () =>
        new Date().toISOString(),
      ).then(afterSave);
    },
    closeVisit: (visit: Visit, closure: VisitClosure) => {
      requireOwnedVisit(visit);
      return closeVisitLocally(
        repository,
        visit,
        closure,
        randomUUID,
        () => new Date().toISOString(),
        activeParameters().version,
      ).then(afterSave);
    },
    close: () => {
      active = false;
      unsubscribe?.();
      const shared = scopedListeners.get(scope);
      for (const listener of deliveryListeners) shared?.delete(listener);
      deliveryListeners.clear();
      if (!shared?.size) scopedListeners.delete(scope);
      return repository.close();
    },
  };
}

export type VisitServices = Awaited<ReturnType<typeof openVisitServices>>;

type VerifiedResources = {
  readonly siteId: string;
  readonly scopeHash: string;
  readonly validUntil: number;
  readonly evaluator: VisitResources;
};

type PreparationDeps = {
  auth: () => Pick<ReturnType<typeof getAuthServices>, 'loadApSession'>;
  loadVerifiedResources: (context: ApSessionContext) => Promise<VerifiedResources>;
  currentSubject: () => string | null;
  activateOfflinePermit?: (
    context: ApSessionContext,
    resources: VerifiedResources,
  ) => Promise<(() => boolean) | null>;
  invalidateOfflinePermit?: () => void;
  isOfflineConfigured?: () => boolean;
  // El proveedor valida la firma, reloj, cuenta e instalación del permiso local.
  loadOfflineAccess?: (subject: string) => Promise<{
    readonly context: ApSessionContext;
    readonly resources: VerifiedResources;
    readonly permitValidUntil: number;
    readonly isScopeCurrent: () => boolean;
  } | null>;
  bindSync?: (
    context: ApSessionContext,
  ) => Promise<(VisitSyncBinding & Pick<ScopedSync, 'isScopeCurrent'>) | null>;
};

export function createVisitPreparation(deps: PreparationDeps): () => Promise<VisitServices> {
  const openVerified = async (
    context: ApSessionContext,
    verified: VerifiedResources,
    validUntil: number,
    isScopeCurrent: () => boolean,
    syncBinding?: ScopedSync,
  ) => {
    const currentAuthorizedSubject = () =>
      Date.now() < validUntil && isScopeCurrent() ? deps.currentSubject() : null;
    if (
      verified.siteId !== context.siteId ||
      verified.scopeHash !== context.scopeHash ||
      !Number.isFinite(verified.validUntil) ||
      !Number.isFinite(validUntil) ||
      Date.now() >= validUntil
    ) {
      throw new Error('AP_RESOURCE_SCOPE_INVALID');
    }
    return openVisitServices(context, verified.evaluator, currentAuthorizedSubject, syncBinding);
  };

  const bindAuthorizedSync = async (context: ApSessionContext): Promise<ScopedSync | undefined> => {
    const binding = await deps.bindSync?.(context);
    return binding
      ? {
          ...binding,
          revalidate: async () => {
            const fresh = await deps.auth().loadApSession(context.scopeHash);
            if (fresh.kind === 'unavailable') throw new Error('AP_SESSION_UNAVAILABLE');
            if (
              fresh.kind !== 'authorized' ||
              fresh.context.subject !== context.subject ||
              fresh.context.scopeHash !== context.scopeHash ||
              fresh.context.siteId !== context.siteId
            ) {
              deps.invalidateOfflinePermit?.();
              throw new Error('AP_REAUTH_REQUIRED');
            }
          },
        }
      : undefined;
  };

  const openCached = async (onlineContext?: ApSessionContext) => {
    if (!deps.loadOfflineAccess || deps.isOfflineConfigured?.() === false) return null;
    const subject = deps.currentSubject();
    const offline = subject ? await deps.loadOfflineAccess(subject) : null;
    if (
      !offline ||
      offline.context.subject !== subject ||
      !offline.isScopeCurrent() ||
      !Number.isFinite(offline.permitValidUntil) ||
      (onlineContext &&
        (onlineContext.scopeHash !== offline.context.scopeHash ||
          onlineContext.siteId !== offline.context.siteId))
    )
      return null;
    return openVerified(
      offline.context,
      offline.resources,
      Math.min(offline.permitValidUntil, offline.resources.validUntil),
      offline.isScopeCurrent,
      await bindAuthorizedSync(offline.context),
    );
  };

  return async () => {
    const result = await deps.auth().loadApSession();
    if (result.kind !== 'unavailable' && result.kind !== 'authorized')
      deps.invalidateOfflinePermit?.();
    if (result.kind === 'reauth-required') throw new Error('AP_REAUTH_REQUIRED');
    if (result.kind === 'forbidden') throw new Error('AP_ACCESS_DENIED');
    if (result.kind === 'installation-revoked') throw new Error('AP_INSTALLATION_REVOKED');
    if (
      result.kind === 'unavailable' &&
      deps.loadOfflineAccess &&
      (deps.isOfflineConfigured?.() ?? true)
    ) {
      const offline = await openCached();
      if (offline) return offline;
      throw new Error('AP_REAUTH_REQUIRED');
    }
    if (result.kind !== 'authorized' && result.kind !== 'scope-changed') {
      throw new Error('AP_SESSION_UNAVAILABLE');
    }
    const { context } = result;
    if (deps.currentSubject() !== context.subject) throw new Error('AP_REAUTH_REQUIRED');
    const verified = await deps.loadVerifiedResources(context).catch((error: unknown) => {
      if (
        error instanceof Error &&
        (error.message === 'AP_RULES_UNAVAILABLE' || error.message === 'AP_CONTENTS_UNAVAILABLE')
      )
        return error;
      deps.invalidateOfflinePermit?.();
      throw error;
    });
    if (verified instanceof Error) {
      const offline = await openCached(context);
      if (offline) return offline;
      throw verified;
    }
    const offlineIsCurrent = await deps.activateOfflinePermit?.(context, verified);
    return openVerified(
      context,
      verified,
      verified.validUntil,
      offlineIsCurrent ?? (() => true),
      await bindAuthorizedSync(context),
    );
  };
}

const installationKeys = createInstallationKeyStore(secureStorage);

let offlineAccess: {
  context: ApSessionContext;
  resources: VerifiedResources;
  installationBinding: string;
  permitValidUntil: number;
  isScopeCurrent: () => boolean;
} | null = null;

// La misma regla en todos los ambientes: cada build trae la llave pública de su ambiente.
// EXPO_PUBLIC_AP_DOCKER_PERMIT_HEX se mantiene como alias del ensayo local existente.
function offlinePermitKey() {
  const legacyHex = process.env.EXPO_PUBLIC_AP_DOCKER_PERMIT_HEX || undefined;
  return {
    keyId:
      process.env.EXPO_PUBLIC_AP_OFFLINE_SIGNING_KEY_ID ||
      (legacyHex ? 'ap-docker-permit' : undefined),
    publicKey: process.env.EXPO_PUBLIC_AP_OFFLINE_PUBLIC_KEY_HEX || legacyHex,
  };
}

let offlineEpoch = 0;
function clearOfflinePermit() {
  offlineEpoch += 1;
  offlineAccess = null;
}

async function loadInstallationBinding() {
  const key = await installationKeys.load();
  return key ? digestStringAsync(CryptoDigestAlgorithm.SHA256, key) : null;
}

authenticationSessionState.subscribe((current, previous) => {
  if (current.user?.id !== previous.user?.id || current.status === 'unauthenticated') {
    clearOfflinePermit();
  }
});

export const getVisitServices = createVisitPreparation({
  auth: getAuthServices,
  bindSync: async (context) => {
    if (authorizedSyncBinder) return authorizedSyncBinder(context);
    const profile = getSyncProtectionProfile();
    if (profile === 'off') return null;
    const epoch = offlineEpoch;
    return {
      client: getAuthServices().httpClient,
      requiresSnapshot: true,
      isScopeCurrent: () =>
        offlineEpoch === epoch &&
        authenticationSessionState.getState().user?.id === context.subject,
      protectOperation: (operation) =>
        profile === 'device'
          ? protectDeviceOperation(operation, context.subject)
          : protectPlainOperation(operation, context.subject),
    };
  },
  currentSubject: () => {
    const { status, user } = authenticationSessionState.getState();
    return status === 'authenticated' ? (user?.id ?? null) : null;
  },
  async loadVerifiedResources(context) {
    // El motor no se consulta aquí: se usa la versión activa local (actualizada tras el login).
    await ruleRefresh.settled();
    const release = await loadCurrentResources(
      getAuthServices().httpClient,
      context.siteId,
      getResourceTrustPolicy(),
      process.env.EXPO_PUBLIC_AP_RESOURCE_TRUSTED_KEYS_JSON,
      Constants.expoConfig?.version ?? '1.0.0',
      rulePackageDeps,
    );
    return {
      siteId: context.siteId,
      scopeHash: context.scopeHash,
      validUntil: release.validUntil,
      evaluator: createRulesAdapter(
        release.ruleSetId,
        () => new Date().toISOString(),
        release.parameters ?? undefined,
      ),
    };
  },
  async activateOfflinePermit(context, resources) {
    const { keyId, publicKey } = offlinePermitKey();
    if (!keyId && !publicKey) return null;
    const installationBinding = await loadInstallationBinding();
    const isValid =
      keyId && publicKey && installationBinding
        ? await verifyOfflinePermit(
            context,
            getEnvironment().appEnvironment,
            { [keyId]: publicKey },
            installationBinding,
          )
        : null;
    if (!isValid || !installationBinding || !context.offlinePermit)
      throw new Error('AP_OFFLINE_PERMIT_INVALID');
    if (
      offlineAccess &&
      (offlineAccess.context.scopeHash !== context.scopeHash ||
        offlineAccess.installationBinding !== installationBinding)
    )
      clearOfflinePermit();
    const epoch = offlineEpoch;
    const isScopeCurrent = () => offlineEpoch === epoch && isValid();
    offlineAccess = {
      context,
      resources,
      installationBinding,
      permitValidUntil: context.offlinePermit.expiresAt,
      isScopeCurrent,
    };
    return isScopeCurrent;
  },
  invalidateOfflinePermit: clearOfflinePermit,
  isOfflineConfigured: () => {
    const { keyId, publicKey } = offlinePermitKey();
    return Boolean(keyId || publicKey);
  },
  async loadOfflineAccess(subject) {
    const cached = offlineAccess;
    if (!cached || cached.context.subject !== subject) return null;
    const installationBinding = await loadInstallationBinding();
    if (!cached.isScopeCurrent() || cached.installationBinding !== installationBinding) return null;
    return cached;
  },
});
