import { createCachedDaneCatalog } from './cached-dane-catalog';
import { createSqliteDaneCatalogStore } from './sqlite-dane-catalog-store';
/**
 * Composition root of the authentication feature: wires storage, HTTP clients, offline
 * services and use cases into a single lazily built instance.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { AxiosAdapter, AxiosInstance } from 'axios';

import { getEnvironment, type Environment } from '../../../core/config/environment';
import { createAuthenticatedHttpClient } from '../../../core/network/authenticated-http-client';
import { createHttpClient } from '../../../core/network/http-client';
import { singleFlight } from '../../../core/network/single-flight';
import { createDeviceSyncTriggerSource } from '../../../core/sync/device-sync-trigger';
import {
  startThrottledSync,
  type SyncTriggerReason,
  type SyncTriggerSource,
} from '../../../core/sync/sync-trigger';
import { createInstallationKeyStore } from '../../../core/security/installation-key-store';
import { createInstallationKeys } from '../../../core/security/installation-registration';
import { secureStorage, type SecureStorage } from '../../../core/storage/secure-storage';
import {
  createHttpOutboxTransport,
  getOfflineServices,
  type OfflineServices,
  type OutboxCycleResult,
  type OutboxTransport,
} from '../../offline';
import { bootstrapSession } from '../application/bootstrap-session';
import type {
  CatalogRepository,
  EmailCodeRepository,
  InstallationMarker,
  LocalDataStore,
  PendingSyncCounter,
  PinHasher,
} from '../application/ports';
import { signOut } from '../application/logout';
import { enrollPin, unlockWithPin } from '../application/pin-access';
import { attemptRefresh, type RefreshOutcome } from '../application/refresh-session';
import { confirmEmail, registerAccount } from '../application/register-account';
import { restoreSession } from '../application/restore-session';
import { signInWithEmailCode, startEmailSignIn } from '../application/sign-in-with-email-code';
import { syncSessionIfNeeded, type SessionSyncOutcome } from '../application/sync-session';
import { createSyncStatusChannel } from '../application/sync-status-channel';
import type { SyncStatus } from '../domain/auth-types';
import { EMAIL_CODE_POLICY } from '../domain/email-code-policy';
import { securityPolicy, type SecurityPolicy } from '../domain/security-policy';
import { createApSessionClient } from './ap-session-client';
import { createCredentialsAuthRepository } from './credentials-auth-repository';
import { cryptoPinHasher } from './crypto-pin-hasher';
import { createDocumentInstallationMarker } from './document-installation-marker';
import { createHttpCatalogRepository } from './http-catalog-repository';
import { createHttpEmailCodeRepository } from './http-email-code-repository';
import { createHttpRegistrationRepository } from './http-registration-repository';
import { createLegacyCredentialCleaner } from './legacy-credential-cleaner';
import { createSecureEnrolledUserStore } from './secure-enrolled-user-store';
import { createSecurePinStore } from './secure-pin-store';
import { createSecureTokenStore } from './secure-token-store';

const INSTALLATION_NAME = 'Aplicacion movil';

export type AuthServices = {
  readonly bootstrap: ReturnType<typeof bootstrapSession>;
  readonly checkSync: ReturnType<typeof restoreSession>;
  readonly enrollPin: ReturnType<typeof enrollPin>;
  readonly unlockWithPin: ReturnType<typeof unlockWithPin>;
  readonly signOut: ReturnType<typeof signOut>;
  readonly subscribeSyncStatus: ReturnType<typeof createSyncStatusChannel>['subscribe'];
  // Cliente con Bearer, X-API-Key y renovación ante 401, para las features que llamen al backend.
  readonly httpClient: AxiosInstance;
  readonly loadApSession: ReturnType<typeof createApSessionClient>;
  // Renueva la sesión si hace falta y publica el resultado en el canal de sincronización.
  readonly syncSession: (current: SyncStatus) => Promise<SessionSyncOutcome>;
  // Ejecuta la tarea al volver la red o la app a primer plano (con espera mínima); devuelve cómo desuscribirse.
  readonly onSyncTrigger: (
    task: (reason: SyncTriggerReason) => Promise<unknown>,
    minIntervalMs?: number,
  ) => () => void;
  // Envía la cola de salida con esta sesión; sin tokens no hay a nombre de quién enviar y devuelve null.
  readonly syncOutbox: () => Promise<OutboxCycleResult | null>;
  // Registra la instalación si aún no tiene API Key; sin red falla y el login lo reintenta.
  readonly ensureInstallation: () => Promise<void>;
  readonly requestEmailCode: EmailCodeRepository['requestCode'];
  readonly signInWithEmailCode: ReturnType<typeof signInWithEmailCode>;
  readonly startEmailSignIn: ReturnType<typeof startEmailSignIn>;
  readonly catalog: CatalogRepository;
  readonly registerAccount: ReturnType<typeof registerAccount>;
  readonly confirmEmail: ReturnType<typeof confirmEmail>;
};

export type AuthServicesDeps = {
  readonly environment: Environment;
  readonly storage: SecureStorage;
  readonly now: () => number;
  readonly hasher?: PinHasher;
  readonly policy?: SecurityPolicy;
  readonly offline?: OfflineServices;
  readonly marker?: InstallationMarker;
  readonly syncTriggerSource?: SyncTriggerSource;
  // Solo para pruebas: transporte de red de todos los clientes HTTP del feature.
  readonly httpAdapter?: AxiosAdapter;
  // Solo para pruebas: fija el código aleatorio del sondeo del correo registrado.
  readonly probeCode?: () => Promise<string>;
};

export const createAuthServices = (deps: AuthServicesDeps): AuthServices => {
  const {
    now,
    hasher = cryptoPinHasher,
    policy = securityPolicy,
    marker = createDocumentInstallationMarker(),
  } = deps;
  // En diferido: la base local solo se abre cuando algo la necesita, nunca al construir los servicios.
  const offline = (): OfflineServices => deps.offline ?? getOfflineServices();
  const pendingSync: PendingSyncCounter = { count: () => offline().countPending() };
  const tokenStore = createSecureTokenStore(deps.storage);
  const userStore = createSecureEnrolledUserStore(deps.storage);
  const pinStore = createSecurePinStore(deps.storage);
  const legacyCredential = createLegacyCredentialCleaner(deps.storage);
  const installationKey = createInstallationKeyStore(deps.storage);
  const localData: LocalDataStore = { clearAll: () => offline().clearAll() };
  const baseUrl = deps.environment.apiBaseUrl;
  // El registro va sin X-API-Key: es justamente para obtenerla.
  const installationKeys = createInstallationKeys({
    http: createHttpClient({
      baseUrl,
      getApiKey: async () => null,
      getAccessToken: async () => null,
      adapter: deps.httpAdapter,
    }),
    store: installationKey,
    appName: INSTALLATION_NAME,
  });
  // Refresh, registro y catálogos no envían el Bearer; el logout lo agrega él mismo. La API Key se
  // registra antes de cualquier llamada si falta.
  const apiKeyHttp = createHttpClient({
    baseUrl,
    getApiKey: installationKeys.ensure,
    getAccessToken: async () => null,
    renewApiKey: installationKeys.renew,
    adapter: deps.httpAdapter,
  });
  const repository = createCredentialsAuthRepository({ http: apiKeyHttp, now });
  const registration = createHttpRegistrationRepository({ http: apiKeyHttp });
  const emailCodes: EmailCodeRepository = createHttpEmailCodeRepository({
    http: apiKeyHttp,
    now,
    probeCode: deps.probeCode,
  });
  const syncChannel = createSyncStatusChannel();
  const attemptRenewal = attemptRefresh({
    repository,
    tokenStore,
    userStore,
    now,
  });
  // Una sola renovación a la vez: con rotación de refresh tokens, dos en paralelo invalidarían la sesión.
  const refresh = singleFlight(async (): Promise<RefreshOutcome> => {
    const { outcome, sessionInvalid } = await attemptRenewal();
    if (sessionInvalid) {
      await Promise.allSettled([tokenStore.clear(), pinStore.clear()]);
      syncChannel.publish('session-closed');
    }
    return outcome;
  });
  const httpClient = createAuthenticatedHttpClient({
    baseUrl,
    resolveApRoute: deps.environment.resolveApRoute,
    getApiKey: installationKey.load,
    renewApiKey: installationKeys.renew,
    adapter: deps.httpAdapter,
    getAccessToken: async () => (await tokenStore.load())?.accessToken ?? null,
    refreshSession: refresh,
    onSessionRejected: () => syncChannel.publish('reauth-required'),
    onSessionRefreshed: () => syncChannel.publish('sync-ok'),
  });
  const endDeps = {
    repository,
    tokenStore,
    userStore,
    pinStore,
    pendingSync,
    localData,
    now,
  };
  const outboxTransport: OutboxTransport = createHttpOutboxTransport(() => httpClient);
  const syncOutbox = async (): Promise<OutboxCycleResult | null> =>
    (await tokenStore.load())
      ? offline().sync({
          transport: outboxTransport,
          onUnauthorized: () => syncChannel.publish('reauth-required'),
        })
      : null;
  const syncSessionNow = syncSessionIfNeeded({ tokenStore, refresh, now });
  const syncSession = async (current: SyncStatus): Promise<SessionSyncOutcome> => {
    const outcome = await syncSessionNow(current);
    if (outcome === 'refreshed') {
      syncChannel.publish('sync-ok');
    } else if (outcome === 'rejected') {
      syncChannel.publish('reauth-required');
    }
    return outcome;
  };

  return {
    bootstrap: bootstrapSession({
      marker,
      tokenStore,
      userStore,
      pinStore,
      legacyCredential,
      installationKey,
      localData,
    }),
    checkSync: restoreSession({ tokenStore, refresh, now }),
    enrollPin: enrollPin({ pinStore, hasher, userStore, now, policy }),
    unlockWithPin: unlockWithPin({ pinStore, hasher, userStore, tokenStore, now, policy }),
    signOut: signOut(endDeps),
    subscribeSyncStatus: syncChannel.subscribe,
    httpClient,
    loadApSession: createApSessionClient(httpClient, refresh),
    syncSession,
    onSyncTrigger: (task, minIntervalMs) =>
      startThrottledSync({
        source: deps.syncTriggerSource ?? createDeviceSyncTriggerSource(),
        run: task,
        now,
        minIntervalMs,
      }),
    syncOutbox,
    // La llave no sale de infraestructura: quien llama solo sabe si quedó registrada.
    ensureInstallation: async () => {
      await installationKeys.ensure();
    },
    requestEmailCode: emailCodes.requestCode,
    startEmailSignIn: startEmailSignIn({ emailCodes, tokenStore, userStore, pinStore, now }),
    signInWithEmailCode: signInWithEmailCode({
      emailCodes,
      tokenStore,
      userStore,
      pinStore,
      policy: EMAIL_CODE_POLICY,
      now,
    }),
    catalog: createCachedDaneCatalog(
      createHttpCatalogRepository(apiKeyHttp),
      createSqliteDaneCatalogStore(baseUrl),
    ),
    registerAccount: registerAccount({ registration }),
    confirmEmail: confirmEmail({ registration, policy: EMAIL_CODE_POLICY }),
  };
};

const memoize = <T>(build: () => T): (() => T) => {
  let cached: { readonly value: T } | null = null;
  return () => {
    cached ??= { value: build() };
    return cached.value;
  };
};

export const getAuthServices = memoize(() =>
  createAuthServices({ environment: getEnvironment(), storage: secureStorage, now: Date.now }),
);
