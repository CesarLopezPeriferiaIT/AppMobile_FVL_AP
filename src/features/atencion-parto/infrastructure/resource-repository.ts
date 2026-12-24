/**
 * Download and verification of the current rules and content resources.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { isAxiosError, type AxiosInstance } from 'axios';
import { isRecord, isNonBlankString } from '../../../core/network/api-envelope';
import {
  parseTrustedResourceKeys,
  verifyContentArtifact,
  publishedParameters,
  type PublishedParameters,
  verifyContentBundle,
  verifyRuleSetPackage,
  appliesToSite,
  type RuleSetReference,
  type VerifiedContentBundle,
} from './resource-verification';
import type { ResourceTrustPolicy } from './resource-trust-policy';
import type { RulePackageStore } from './rule-package-store';

// These candidate profiles match U-03/U-05. FVL's institutional key and approval process remain
// subject to D-02/D-04/D-06. A manifest alone never grants permission to evaluate captures.
export async function inspectResourceManifest(http: Pick<AxiosInstance, 'get'>): Promise<string> {
  const { data: body } = await http.get<unknown>('/ap/rule-sets/current');
  if (
    !isRecord(body) ||
    body.error !== false ||
    !isRecord(body.data) ||
    !isNonBlankString(body.data.ruleSetId)
  ) {
    throw new Error('INVALID_RESOURCE_MANIFEST');
  }
  return body.data.ruleSetId;
}

type ResourceKind = 'RULES' | 'CONTENTS';

async function readCurrent(
  http: Pick<AxiosInstance, 'get'>,
  path: string,
  idField: string,
  kind: ResourceKind,
  siteId: string,
  now: number,
) {
  const { data: body } = await http
    .get<unknown>(path, { params: { siteId } })
    .catch((error: unknown) => {
      const status = isAxiosError(error) ? error.response?.status : undefined;
      if (status === 401) throw new Error('AP_REAUTH_REQUIRED');
      if (status === 403) throw new Error('AP_ACCESS_DENIED');
      throw new Error(status === 404 ? `AP_${kind}_MISSING` : `AP_${kind}_UNAVAILABLE`);
    });
  if (!isRecord(body) || body.error !== false || body.code !== 'OK' || !isRecord(body.data)) {
    throw new Error(`AP_${kind}_INVALID`);
  }
  const resource = body.data;
  const from = typeof resource.validFrom === 'string' ? Date.parse(resource.validFrom) : NaN;
  const until = typeof resource.validUntil === 'string' ? Date.parse(resource.validUntil) : NaN;
  if (
    typeof resource.siteId !== 'string' ||
    !appliesToSite(resource.siteId, siteId) ||
    !isNonBlankString(resource[idField]) ||
    !isNonBlankString(resource.version) ||
    !Number.isFinite(from) ||
    !Number.isFinite(until) ||
    from >= until
  ) {
    throw new Error(`AP_${kind}_INVALID`);
  }
  if (now < from || now >= until) throw new Error(`AP_${kind}_OUTSIDE_VALIDITY`);
  return resource;
}

async function readPackage(
  http: Pick<AxiosInstance, 'get'>,
  path: string,
  siteId: string,
  kind: ResourceKind,
) {
  const { data: body } = await http
    .get<unknown>(path, { params: { siteId } })
    .catch((error: unknown) => {
      throw mapResourceRequestError(error, kind);
    });
  if (!isRecord(body) || body.error !== false || body.code !== 'OK' || !isRecord(body.data)) {
    throw new Error(`AP_${kind}_INVALID`);
  }
  return body.data;
}

function mapResourceRequestError(error: unknown, kind: ResourceKind): Error {
  const status = isAxiosError(error) ? error.response?.status : undefined;
  if (status === 401) return new Error('AP_REAUTH_REQUIRED');
  if (status === 403) return new Error('AP_ACCESS_DENIED');
  if (status === 404) return new Error(`AP_${kind}_MISSING`);
  return new Error(`AP_${kind}_UNAVAILABLE`);
}

/** Online discovery. These responses are inputs to verification, not trusted resources. */
export async function inspectCurrentResources(
  http: Pick<AxiosInstance, 'get'>,
  siteId: string,
  now = Date.now(),
) {
  const rules = await readCurrent(http, '/ap/rule-sets/current', 'ruleSetId', 'RULES', siteId, now);
  const contents = await readCurrent(
    http,
    '/ap/content-bundles/current',
    'bundleId',
    'CONTENTS',
    siteId,
    now,
  );
  return { rules, contents };
}

export interface RulePackageDeps {
  readonly store: RulePackageStore;
  /** Versión del evaluador instalado (`VERSION_EVALUADOR` del motor). */
  readonly evaluatorVersion: string;
  /** Activa en memoria el motor de un paquete ya verificado. */
  readonly register: (ruleSetId: string, payload: Record<string, unknown>) => void;
  /** Deja como vigente en memoria un paquete ya registrado. */
  readonly activate: (ruleSetId: string) => void;
}

type TrustedKeysOrPending = Parameters<typeof verifyRuleSetPackage>[3];

const referenceOf = (value: unknown): RuleSetReference | null =>
  isRecord(value) ? (value as unknown as RuleSetReference) : null;

const trustedKeysFor = (trustPolicy: ResourceTrustPolicy, trustedKeysJson: string | undefined) =>
  trustPolicy === 'signed' ? parseTrustedResourceKeys(trustedKeysJson) : null;

/** Verifica un paquete guardado; la vigencia no se exige: una visita termina con el paquete con que empezó. */
const verifyStored = (
  value: unknown,
  siteId: string,
  trustedKeys: TrustedKeysOrPending,
  deps: RulePackageDeps,
  appVersion: string,
) => {
  const reference = referenceOf(value);
  if (!reference) return Promise.resolve(null);
  return verifyRuleSetPackage(
    value,
    reference,
    siteId,
    trustedKeys,
    deps.evaluatorVersion,
    appVersion,
    Date.parse(reference.validFrom),
  ).catch(() => null);
};

/**
 * Consulta el motor vigente en Reglas Clínicas (que lo lee de la BD), lo descarga solo si cambió, lo
 * verifica, lo guarda en SQLite y lo deja como versión activa. Cualquier fallo deja intacta la
 * versión activa anterior.
 */
async function downloadRuleSet(
  http: Pick<AxiosInstance, 'get'>,
  siteId: string,
  trustPolicy: ResourceTrustPolicy,
  trustedKeysJson: string | undefined,
  appVersion: string,
  deps: RulePackageDeps,
  now = Date.now(),
) {
  const reference = (await readCurrent(
    http,
    '/ap/rule-sets/current',
    'ruleSetId',
    'RULES',
    siteId,
    now,
  )) as unknown as RuleSetReference;
  if (!isRecord(reference.evaluatorCompatibility)) throw new Error('AP_RULES_INVALID');
  const trustedKeys = trustedKeysFor(trustPolicy, trustedKeysJson);
  const verifyAgainstReference = (value: unknown) =>
    verifyRuleSetPackage(
      value,
      reference,
      siteId,
      trustedKeys,
      deps.evaluatorVersion,
      appVersion,
      now,
    );
  const stored = await deps.store.get(reference.ruleSetId).catch(() => null);
  let verified = stored ? await verifyAgainstReference(stored).catch(() => null) : null;
  if (!verified) {
    const published = await readPackage(
      http,
      `/ap/rule-sets/${encodeURIComponent(reference.ruleSetId)}`,
      siteId,
      'RULES',
    );
    verified = await verifyAgainstReference(published);
    await deps.store.save(verified.ruleSetId, verified.validFrom, published);
  }
  deps.register(verified.ruleSetId, verified.payload);
  await deps.store.setActiveId(verified.ruleSetId);
  deps.activate(verified.ruleSetId);
  return verified;
}

/** Tras un login exitoso con conexión: descarga de la BD el paquete vigente (ver `downloadRuleSet`). */
export async function refreshRulePackage(
  http: Pick<AxiosInstance, 'get'>,
  siteId: string,
  trustPolicy: ResourceTrustPolicy,
  trustedKeysJson: string | undefined,
  appVersion: string,
  deps: RulePackageDeps,
  now = Date.now(),
) {
  const verified = await downloadRuleSet(
    http,
    siteId,
    trustPolicy,
    trustedKeysJson,
    appVersion,
    deps,
    now,
  );
  return { ruleSetId: verified.ruleSetId, ruleSetVersion: String(verified.payload.version) };
}

/**
 * Versión de trabajo sin consultar la red: la activa guardada; si falta o está dañada, la guardada
 * más reciente que verifique; si no hay ninguna, null (la app no trae reglas empaquetadas).
 */
async function workingRuleSet(
  siteId: string,
  trustedKeys: TrustedKeysOrPending,
  deps: RulePackageDeps,
  appVersion: string,
) {
  const stored = await deps.store.all().catch(() => []);
  const activeId = await deps.store.getActiveId().catch(() => null);
  const ordered = [
    ...stored.filter((value) => referenceOf(value)?.ruleSetId === activeId),
    ...stored.filter((value) => referenceOf(value)?.ruleSetId !== activeId),
  ];
  let working: { ruleSetId: string; payload: Record<string, unknown> } | null = null;
  for (const value of ordered) {
    const verified = await verifyStored(value, siteId, trustedKeys, deps, appVersion);
    if (!verified) continue;
    // Todas las guardadas quedan disponibles para las visitas que empezaron con ellas.
    deps.register(verified.ruleSetId, verified.payload);
    working ??= verified;
  }
  if (working) deps.activate(working.ruleSetId);
  return working;
}

/** HU-34: parámetros clínicos del paquete; un error conserva los vigentes en la app. */
function packageParameters(payload: Record<string, unknown>): {
  readonly parameters: PublishedParameters | null;
  readonly parametersError?: string;
} {
  try {
    return { parameters: publishedParameters(payload.parametros) };
  } catch (error) {
    return {
      parameters: null,
      parametersError:
        error instanceof Error ? error.message.split(':')[0]! : 'AP_PARAMETERS_INVALID',
    };
  }
}

/** Reglas guardadas en el equipo, sin red: para abrir AP con un permiso sin conexión. */
export async function loadStoredRuleSet(
  siteId: string,
  trustPolicy: ResourceTrustPolicy,
  trustedKeysJson: string | undefined,
  appVersion: string,
  deps: RulePackageDeps,
) {
  const rules = await workingRuleSet(
    siteId,
    trustedKeysFor(trustPolicy, trustedKeysJson),
    deps,
    appVersion,
  );
  if (!rules) throw new Error('AP_RULES_NOT_DOWNLOADED');
  return { ruleSetId: rules.ruleSetId, parameters: packageParameters(rules.payload).parameters };
}

/**
 * Recursos para abrir AP. Las reglas salen de la versión activa local (se actualizan tras el login);
 * si el equipo aún no tiene ninguna, se descargan aquí de la BD y, si no se puede, AP queda bloqueada.
 * Los contenidos se siguen verificando en línea. En `signed` se exige firma.
 */
export async function loadCurrentResources(
  http: Pick<AxiosInstance, 'get'>,
  siteId: string,
  trustPolicy: ResourceTrustPolicy,
  trustedKeysJson: string | undefined,
  appVersion: string,
  deps: RulePackageDeps,
  now = Date.now(),
) {
  const signed = trustPolicy === 'signed';
  const contentsReference = await readCurrent(
    http,
    '/ap/content-bundles/current',
    'bundleId',
    'CONTENTS',
    siteId,
    now,
  );
  const trustedKeys = trustedKeysFor(trustPolicy, trustedKeysJson);
  const rules =
    (await workingRuleSet(siteId, trustedKeys, deps, appVersion)) ??
    (await downloadRuleSet(http, siteId, trustPolicy, trustedKeysJson, appVersion, deps, now));
  const contents = await verifyContentBundle(
    contentsReference,
    siteId,
    trustedKeys ?? new Map(),
    appVersion,
    now,
    signed,
  );

  for (const item of contents.items) {
    const path = `/ap/content-items/${encodeURIComponent(item.contentId)}/versions/${encodeURIComponent(item.version)}`;
    const response = await http
      .get<unknown>(path, {
        params: { siteId },
        responseType: 'arraybuffer',
      })
      .catch((error: unknown) => {
        throw mapResourceRequestError(error, 'CONTENTS');
      });
    await verifyContentArtifact(response.data, item.digest.value);
  }

  const validUntil = Date.parse(contents.validUntil);
  if (!Number.isFinite(validUntil) || now >= validUntil) {
    throw new Error('AP_RESOURCE_OUTSIDE_VALIDITY');
  }
  return {
    ruleSetId: rules.ruleSetId,
    ruleSetVersion: String(rules.payload.version),
    ...packageParameters(rules.payload),
    contentBundleId: contents.bundleId,
    contentVersion: contents.version,
    contentArtifactCount: contents.items.length,
    validUntil,
  };
}

export async function loadModuleManifest(
  http: Pick<AxiosInstance, 'get'>,
  siteId: string,
  policy: ResourceTrustPolicy,
  keys: string | undefined,
  appVersion: string,
  now: number,
): Promise<VerifiedContentBundle> {
  const raw = await readCurrent(
    http,
    '/ap/content-bundles/current',
    'bundleId',
    'CONTENTS',
    siteId,
    now,
  );
  return verifyContentBundle(
    raw,
    siteId,
    policy === 'signed' ? parseTrustedResourceKeys(keys) : new Map(),
    appVersion,
    now,
    policy === 'signed',
  );
}

export async function loadModuleArtifact(
  http: Pick<AxiosInstance, 'get'>,
  siteId: string,
  item: VerifiedContentBundle['items'][number],
): Promise<Uint8Array> {
  const path = `/ap/content-items/${encodeURIComponent(item.contentId)}/versions/${encodeURIComponent(item.version)}`;
  const { data } = await http
    .get<unknown>(path, { params: { siteId }, responseType: 'arraybuffer' })
    .catch((error: unknown) => {
      throw mapResourceRequestError(error, 'CONTENTS');
    });
  await verifyContentArtifact(data, item.digest.value);
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (data instanceof Uint8Array) return data;
  throw new Error('AP_MODULE_INVALID');
}
