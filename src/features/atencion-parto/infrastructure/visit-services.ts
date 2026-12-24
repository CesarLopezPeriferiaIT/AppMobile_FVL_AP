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
import { createSerialQueue, type SerialQueue } from '../../../core/storage/serial-queue';
import { secureStorage } from '../../../core/storage/secure-storage';
import { createInstallationKeyStore } from '../../../core/security/installation-key-store';
import { singleFlight } from '../../../core/network/single-flight';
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
  loadStoredRuleSet,
  loadModuleManifest,
  loadModuleArtifact,
} from './resource-repository';
import { getResourceTrustPolicy } from './resource-trust-policy';
import { createRulesAdapter } from './rules-adapter';
import { rulePackageDeps, ruleRefresh } from './rule-refresh';
import { createVisitRepository, importLegacyVisitPartition } from './sqlite-visit-repository';
import { createProtectedVisitSync, type VisitSyncBinding } from './ap-sync-transport';
import {
  getSyncProtectionProfile,
  protectDeviceOperation,
  protectPlainOperation,
} from './sync-protection';
import { createOfflineAccessStore } from './offline-access-store';
import { verifyOfflinePermit } from './offline-permit';
import type { SqlDatabase } from '../../offline/infrastructure/sql-database';
import { createDeviceSyncTriggerSource } from '../../../core/sync/device-sync-trigger';
import { prepareOfflineModules } from '../application/sync-offline-modules';
import { usableModuleBundle, type OfflineModuleBundle } from '../domain/offline-module';

type ScopedSync = VisitSyncBinding & {
  readonly revalidate: () => Promise<void>;
  readonly isScopeCurrent: () => boolean;
  /** Continúa el envío en segundo plano si se cierra una pantalla con cambios sin enviar. */
  readonly resume?: () => void;
};

const partitionQueues = new Map<string, SerialQueue>();
const unsentScopes = new Set<string>();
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

const partitionScope = (subject: string) =>
  digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    JSON.stringify([getEnvironment().appEnvironment, subject]),
  );
const partitionName = (scope: string) => `ap-${scope}.db`;

/**
 * Abre la base cifrada de una cuenta. Las pantallas y el envío en segundo plano reciben la misma conexión,
 * así que también comparten la cola: dos transacciones nunca se mezclan.
 */
async function openPartition(scope: string, prepare?: (db: SqlDatabase) => Promise<void>) {
  const name = partitionName(scope);
  const keyName = `fvl.ap.${scope}.key`;
  const serial = partitionQueues.get(scope) ?? createSerialQueue();
  partitionQueues.set(scope, serial);
  const storedKey = await secureStorage.getItem(keyName);
  if ((await expoSqliteDriver.exists(name)) && (!storedKey || !isValidDatabaseKey(storedKey))) {
    throw new Error('PARTITION_KEY_UNAVAILABLE');
  }
  const keyStore = createDatabaseKeyStore({
    getItem: () => secureStorage.getItem(keyName),
    setItem: (_, value) => secureStorage.setItem(keyName, value),
    deleteItem: () => secureStorage.deleteItem(keyName),
  });
  const db = await serial(async () => {
    const opened = await expoSqliteDriver.open(name);
    try {
      const cipher = await opened.first<{ cipher_version: string }>('PRAGMA cipher_version');
      if (!cipher?.cipher_version) throw new Error('CIPHER_UNAVAILABLE');
      const key = await keyStore.loadOrCreate();
      await opened.exec(`PRAGMA key = "x'${key}'"`);
      await opened.exec('PRAGMA foreign_keys = ON');
      await runMigrations(opened, visitMigrations, Date.now);
      await prepare?.(opened);
      return opened;
    } catch (error) {
      await opened.close();
      throw error;
    }
  });
  return { db, serial };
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
  const scope = await partitionScope(context.subject);
  const name = partitionName(scope);
  const legacyScope = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    JSON.stringify([getEnvironment().appEnvironment, context.subject, context.siteId]),
  );
  const legacyName = `ap-${legacyScope}.db`;
  const legacyKeyName = `fvl.ap.${legacyScope}.key`;
  const { db, serial } = await openPartition(scope, async (opened) => {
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
        await importLegacyVisitPartition(legacyDb, opened, legacyName, new Date().toISOString());
      } finally {
        await legacyDb.close();
      }
    }
    if (currentSubject() !== owner) throw new Error('AUTH_REQUIRED');
  });
  const repository = createVisitRepository(db, syncBinding?.requiresSnapshot, serial);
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
          // Un cambio guardado durante el envío vuelve a marcarla.
          unsentScopes.delete(scope);
          const attempt = (async () => {
            await syncBinding.revalidate();
            requireAccess();
            if (!syncBinding.isScopeCurrent()) throw new Error('AP_REAUTH_REQUIRED');
            await sync();
            requireAccess();
          })()
            .catch((error: unknown) => {
              unsentScopes.add(scope);
              // Se cerró la pantalla que enviaba: el envío sigue en segundo plano.
              if (!active) syncBinding.resume?.();
              throw error;
            })
            .finally(() => {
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
    unsentScopes.add(scope);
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
    /** Vuelve a poner en cola lo que el servidor rechazó, a pedido del profesional. */
    retryRejected: () => {
      requireAccess();
      return repository.retryRejected();
    },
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
      if (unsentScopes.has(scope)) syncBinding?.resume?.();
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
  ) => Promise<(VisitSyncBinding & Pick<ScopedSync, 'isScopeCurrent' | 'resume'>) | null>;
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
      throw new Error('AP_OFFLINE_PERMIT_UNAVAILABLE');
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

const offlineAccessStore = createOfflineAccessStore(secureStorage);

// Con conexión, el permiso se renueva a lo sumo cada hora: así se conserva casi toda su vigencia al quedar sin red.
const OFFLINE_RENEWAL_MS = 3_600_000;

let offlineAccess: {
  context: ApSessionContext;
  resources: VerifiedResources;
  installationBinding: string;
  permitValidUntil: number;
  isValid: () => boolean;
} | null = null;

// La misma regla en todos los ambientes: cada build trae la llave pública de su ambiente.
// EXPO_PUBLIC_AP_DOCKER_PERMIT_HEX se mantiene como alias del ensayo local existente y solo vale con un
// host http local: un .env.local olvidado no debe exigir ese permiso en un ambiente institucional.
function offlinePermitKey() {
  const institutional = /^https:/i.test(process.env.EXPO_PUBLIC_API_HOST ?? '');
  const legacyHex = institutional
    ? undefined
    : process.env.EXPO_PUBLIC_AP_DOCKER_PERMIT_HEX || undefined;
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

/** Olvida el acceso sin conexión, también el guardado: cierre de sesión o acceso negado por el servidor. */
function forgetOfflineAccess() {
  clearOfflinePermit();
  void offlineAccessStore.clear().catch(() => undefined);
}

async function loadInstallationBinding() {
  const key = await installationKeys.load();
  return key ? digestStringAsync(CryptoDigestAlgorithm.SHA256, key) : null;
}

const isOfflineConfigured = () => {
  const { keyId, publicKey } = offlinePermitKey();
  return Boolean(keyId || publicKey);
};

const currentSubject = () => {
  const { status, user } = authenticationSessionState.getState();
  return status === 'authenticated' ? (user?.id ?? null) : null;
};

/** Vigente mientras no cambie la sesión. Si el permiso se renueva, una visita abierta usa el nuevo. */
const scopeGuard = () => {
  const epoch = offlineEpoch;
  return () => offlineEpoch === epoch && Boolean(offlineAccess?.isValid());
};

const rememberOfflineAccess = (access: NonNullable<typeof offlineAccess>) =>
  offlineAccessStore
    .save({
      context: access.context,
      validUntil: access.resources.validUntil,
      lastSeenAt: Date.now(),
    })
    // Si no se pudo guardar, el permiso sirve igual mientras la app siga abierta.
    .catch(() => undefined);

async function loadVerifiedResources(context: ApSessionContext): Promise<VerifiedResources> {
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
}

/**
 * Activa y guarda el permiso recibido con conexión. Si el servidor no lo entrega o no es válido devuelve
 * null: AP sigue funcionando en línea y solo queda sin acceso cuando no haya red.
 */
async function activateOfflinePermit(context: ApSessionContext, resources: VerifiedResources) {
  const { keyId, publicKey } = offlinePermitKey();
  if (!keyId || !publicKey || !context.offlinePermit) return null;
  if (currentSubject() !== context.subject) return null;
  const startedAt = offlineEpoch;
  const installationBinding = await loadInstallationBinding();
  const isValid = installationBinding
    ? await verifyOfflinePermit(
        context,
        getEnvironment().appEnvironment,
        { [keyId]: publicKey },
        installationBinding,
      )
    : null;
  // La sesión pudo cerrarse mientras se verificaba: no se revive su permiso.
  if (!isValid || !installationBinding || offlineEpoch !== startedAt) return null;
  if (
    offlineAccess &&
    (offlineAccess.context.scopeHash !== context.scopeHash ||
      offlineAccess.installationBinding !== installationBinding)
  )
    clearOfflinePermit();
  offlineAccess = {
    context,
    resources,
    installationBinding,
    permitValidUntil: context.offlinePermit.expiresAt,
    isValid,
  };
  await rememberOfflineAccess(offlineAccess);
  return scopeGuard();
}

/** Recupera el permiso guardado tras cerrar la app. Repite todas las verificaciones, sin red. */
async function restoreOfflineAccess(subject: string, installationBinding: string) {
  const { keyId, publicKey } = offlinePermitKey();
  const stored = await offlineAccessStore.load();
  if (!stored || !keyId || !publicKey || stored.context.subject !== subject) return null;
  const startedAt = offlineEpoch;
  const isValid = await verifyOfflinePermit(
    stored.context,
    getEnvironment().appEnvironment,
    { [keyId]: publicKey },
    installationBinding,
    stored.lastSeenAt,
  );
  if (!isValid || !stored.context.offlinePermit) return null;
  const rules = await loadStoredRuleSet(
    stored.context.siteId,
    getResourceTrustPolicy(),
    process.env.EXPO_PUBLIC_AP_RESOURCE_TRUSTED_KEYS_JSON,
    Constants.expoConfig?.version ?? '1.0.0',
    rulePackageDeps,
  );
  if (offlineEpoch !== startedAt) return null;
  offlineAccess = {
    context: stored.context,
    resources: {
      siteId: stored.context.siteId,
      scopeHash: stored.context.scopeHash,
      validUntil: stored.validUntil,
      // Con los parámetros del paquete guardado AP abre sin red aunque nunca se haya entrado a Visitas.
      evaluator: createRulesAdapter(
        rules.ruleSetId,
        () => new Date().toISOString(),
        rules.parameters ?? undefined,
      ),
    },
    installationBinding,
    permitValidUntil: stored.context.offlinePermit.expiresAt,
    isValid,
  };
  return offlineAccess;
}

async function loadOfflineAccess(subject: string) {
  const installationBinding = await loadInstallationBinding();
  if (!installationBinding) return null;
  const access = offlineAccess ?? (await restoreOfflineAccess(subject, installationBinding));
  if (
    !access ||
    access.context.subject !== subject ||
    access.installationBinding !== installationBinding ||
    !access.isValid()
  )
    return null;
  await rememberOfflineAccess(access);
  return { ...access, isScopeCurrent: scopeGuard() };
}

/**
 * Deja listo el trabajo sin conexión sin abrir AP: se llama tras cada login y al volver la red o la app,
 * para poder iniciar una visita sin red aunque nunca se haya entrado a Visitas.
 */
export const prepareOfflineAccess = singleFlight(async (): Promise<void> => {
  const subject = currentSubject();
  if (!subject || !isOfflineConfigured()) return;
  const result = await getAuthServices().loadApSession();
  if (result.kind === 'unavailable' || result.kind === 'invalid-response') return;
  if (result.kind !== 'authorized' && result.kind !== 'scope-changed') {
    forgetOfflineAccess();
    return;
  }
  if (result.context.subject !== subject || currentSubject() !== subject) return;
  await activateOfflinePermit(result.context, await loadVerifiedResources(result.context));
});

const needsRenewal = () =>
  !offlineAccess?.isValid() ||
  Date.now() - (offlineAccess.context.offlinePermit?.issuedAt ?? 0) >= OFFLINE_RENEWAL_MS;

/** Estado de envío de la cuenta, leído solo de la base local: sirve sin red y sin permiso vigente. */
async function readLocalDelivery(subject: string) {
  const scope = await partitionScope(subject);
  if (!(await expoSqliteDriver.exists(partitionName(scope)))) return [];
  const { db, serial } = await openPartition(scope);
  const repository = createVisitRepository(db, true, serial);
  try {
    return await repository.delivery();
  } finally {
    await repository.close();
  }
}

/** Visitas de la sesión actual con cambios que no han llegado al servidor, incluidas las retenidas. */
export async function countUnsentVisits(): Promise<number> {
  const subject = currentSubject();
  if (!subject) return 0;
  return (await readLocalDelivery(subject)).filter(({ remaining }) => remaining > 0).length;
}

// Lo retenido por conflicto o rechazo espera revisión; no se reintenta solo.
const isSendable = (row: { readonly remaining: number; readonly state: string }) =>
  row.remaining > 0 && row.state !== 'conflict' && row.state !== 'rejected';

// Un envío iniciado por una pantalla se interrumpe si esta se cierra: se reintenta una vez con los propios servicios.
const BACKGROUND_ATTEMPTS = 2;

/**
 * Envía lo pendiente desde cualquier pantalla, con la app abierta y la sesión iniciada. Usa el mismo envío
 * de Visitas: si ya hay uno en curso se une a él y no repite operaciones.
 */
export const syncPendingVisits = singleFlight(async (): Promise<void> => {
  const subject = currentSubject();
  if (!subject || getSyncProtectionProfile() === 'off') return;
  if (!(await readLocalDelivery(subject)).some(isSendable)) return;
  const services = await getVisitServices();
  try {
    for (let attempt = 0; attempt < BACKGROUND_ATTEMPTS; attempt += 1) {
      if (!services.syncPending) return;
      await services.syncPending();
      if (!(await services.delivery()).some(isSendable)) return;
    }
  } finally {
    await services.close();
  }
});

/**
 * Tras el login y al volver la red o la app a primer plano: renueva el permiso sin conexión y envía lo
 * pendiente. Si llega un aviso durante una ejecución, se repite al terminar para no perderlo.
 */
export function subscribeOfflineAccess(): () => void {
  let running = false;
  let again = false;
  const run = async (): Promise<void> => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    do {
      again = false;
      if (currentSubject() && isOfflineConfigured() && needsRenewal())
        await prepareOfflineAccess().catch(() => undefined);
      await syncPendingVisits().catch(() => undefined);
    } while (again);
    running = false;
  };
  const stopLogin = authenticationSessionState.subscribe((current, previous) => {
    if (current.status === 'authenticated' && previous.status !== 'authenticated') void run();
  });
  let stopTrigger = () => {};
  try {
    // Sin espera mínima: abrir la app sin red y recuperarla enseguida también debe enviar.
    stopTrigger = getAuthServices().onSyncTrigger(async () => {
      void run();
    }, 0);
  } catch {
    // Con configuración inválida no hay servicios; la pantalla de error ya lo explica.
  }
  return () => {
    stopLogin();
    stopTrigger();
  };
}

authenticationSessionState.subscribe((current, previous) => {
  // Cerrar sesión deja al equipo sin usuario: se borra también lo guardado.
  if (previous.user && !current.user) forgetOfflineAccess();
  else if (current.user?.id !== previous.user?.id || current.status === 'unauthenticated')
    clearOfflinePermit();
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
      resume: () => void syncPendingVisits().catch(() => undefined),
      isScopeCurrent: () =>
        offlineEpoch === epoch &&
        authenticationSessionState.getState().user?.id === context.subject,
      protectOperation: (operation) =>
        profile === 'device'
          ? protectDeviceOperation(operation, context.subject)
          : protectPlainOperation(operation, context.subject),
    };
  },
  currentSubject,
  loadVerifiedResources,
  activateOfflinePermit,
  invalidateOfflinePermit: forgetOfflineAccess,
  isOfflineConfigured,
  loadOfflineAccess,
});
