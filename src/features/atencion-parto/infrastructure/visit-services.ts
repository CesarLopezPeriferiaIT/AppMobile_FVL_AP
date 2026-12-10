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
  type VisitClosure,
} from '../application/visit-lifecycle';
import type { ScreenId, Visit } from '../domain/visit';
import { visitMigrations } from './migrations';
import { loadCurrentResources } from './resource-repository';
import { getResourceTrustPolicy } from './resource-trust-policy';
import { createRulesAdapter, formDefinitions } from './rules-adapter';
import { createVisitRepository, importLegacyVisitPartition } from './sqlite-visit-repository';
import { createProtectedVisitSync, type VisitSyncBinding } from './ap-sync-transport';
import { verifyOfflinePermit } from './offline-permit';

type ScopedSync = VisitSyncBinding & {
  readonly revalidate: () => Promise<void>;
  readonly isScopeCurrent: () => boolean;
};

export async function openVisitServices(
  context: ApSessionContext,
  resources: VisitResources,
  currentSubject: () => string | null,
  syncBinding?: ScopedSync,
) {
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
  const repository = createVisitRepository(db);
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
    });
  const syncMethods: { readonly syncPending?: () => Promise<void> } =
    sync && syncBinding
      ? {
          syncPending: async () => {
            requireAccess();
            await syncBinding.revalidate();
            requireAccess();
            if (!syncBinding.isScopeCurrent()) throw new Error('AP_REAUTH_REQUIRED');
            await sync();
            requireAccess();
            if (!syncBinding.isScopeCurrent()) throw new Error('AP_REAUTH_REQUIRED');
          },
        }
      : {};
  return {
    ...syncMethods,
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
    save: (visit: Visit, fields: Visit['fields'], screen?: ScreenId) => {
      requireAccess();
      if (visit.subject !== context.subject) throw new Error('FORBIDDEN');
      return saveVisitStep(
        repository,
        resources,
        visit,
        fields,
        randomUUID,
        () => new Date().toISOString(),
        screen,
      );
    },
    labor: (visit: Visit, action: LaborAction) => {
      requireOwnedVisit(visit);
      return advanceLabor(repository, visit, action, randomUUID, () => new Date().toISOString());
    },
    confirmContinues: (visit: Visit) => {
      requireOwnedVisit(visit);
      return confirmVisitContinues(repository, visit, randomUUID, () => new Date().toISOString());
    },
    markClosePending: (visit: Visit) => {
      requireOwnedVisit(visit);
      return markVisitClosePending(repository, visit, randomUUID, () => new Date().toISOString());
    },
    closeVisit: (visit: Visit, closure: VisitClosure) => {
      requireOwnedVisit(visit);
      return closeVisitLocally(repository, visit, closure, randomUUID, () =>
        new Date().toISOString(),
      );
    },
    close: () => {
      active = false;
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

  return async () => {
    const result = await deps.auth().loadApSession();
    if (result.kind !== 'unavailable') deps.invalidateOfflinePermit?.();
    if (result.kind === 'reauth-required') throw new Error('AP_REAUTH_REQUIRED');
    if (result.kind === 'forbidden') throw new Error('AP_ACCESS_DENIED');
    if (result.kind === 'installation-revoked') throw new Error('AP_INSTALLATION_REVOKED');
    if (
      result.kind === 'unavailable' &&
      deps.loadOfflineAccess &&
      (deps.isOfflineConfigured?.() ?? true)
    ) {
      const subject = deps.currentSubject();
      const offline = subject ? await deps.loadOfflineAccess(subject) : null;
      if (
        !offline ||
        offline.context.subject !== subject ||
        !Number.isFinite(offline.permitValidUntil)
      )
        throw new Error('AP_REAUTH_REQUIRED');
      return openVerified(
        offline.context,
        offline.resources,
        Math.min(offline.permitValidUntil, offline.resources.validUntil),
        offline.isScopeCurrent,
      );
    }
    if (result.kind !== 'authorized' && result.kind !== 'scope-changed') {
      throw new Error('AP_SESSION_UNAVAILABLE');
    }
    const { context } = result;
    if (deps.currentSubject() !== context.subject) throw new Error('AP_REAUTH_REQUIRED');
    const verified = await deps.loadVerifiedResources(context);
    const offlineIsCurrent = await deps.activateOfflinePermit?.(context, verified);
    const binding = await deps.bindSync?.(context);
    const syncBinding = binding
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
    return openVerified(
      context,
      verified,
      verified.validUntil,
      offlineIsCurrent ?? (() => true),
      syncBinding,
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

function clearOfflinePermit() {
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
  currentSubject: () => {
    const { status, user } = authenticationSessionState.getState();
    return status === 'authenticated' ? (user?.id ?? null) : null;
  },
  async loadVerifiedResources(context) {
    const release = await loadCurrentResources(
      getAuthServices().httpClient,
      context.siteId,
      getResourceTrustPolicy(),
      process.env.EXPO_PUBLIC_AP_RESOURCE_TRUSTED_KEYS_JSON,
      formDefinitions,
      formDefinitions.version,
      Constants.expoConfig?.version ?? '1.0.0',
    );
    return {
      siteId: context.siteId,
      scopeHash: context.scopeHash,
      validUntil: release.validUntil,
      evaluator: createRulesAdapter(
        release.ruleSetId,
        () => new Date().toISOString(),
        release.ruleSetVersion,
      ),
    };
  },
  async activateOfflinePermit(context, resources) {
    const keyId = process.env.EXPO_PUBLIC_AP_OFFLINE_SIGNING_KEY_ID;
    const publicKey = process.env.EXPO_PUBLIC_AP_OFFLINE_PUBLIC_KEY_HEX;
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
    const isScopeCurrent = () => offlineAccess?.isScopeCurrent === isScopeCurrent && isValid();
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
  isOfflineConfigured: () =>
    Boolean(
      process.env.EXPO_PUBLIC_AP_OFFLINE_SIGNING_KEY_ID ||
      process.env.EXPO_PUBLIC_AP_OFFLINE_PUBLIC_KEY_HEX,
    ),
  async loadOfflineAccess(subject) {
    const cached = offlineAccess;
    if (!cached || cached.context.subject !== subject) return null;
    const installationBinding = await loadInstallationBinding();
    if (!cached.isScopeCurrent() || cached.installationBinding !== installationBinding) return null;
    return cached;
  },
});
