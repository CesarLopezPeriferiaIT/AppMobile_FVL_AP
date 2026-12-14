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
  extractPublishedParameters,
  publishedParameters,
  type PublishedParameters,
  verifyContentBundle,
  verifyRuleSetPackage,
  type RuleSetReference,
  type VerifiedContentBundle,
} from './resource-verification';
import type { ResourceTrustPolicy } from './resource-trust-policy';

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
    resource.siteId !== siteId ||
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

export async function loadVerifiedCurrentResources(
  http: Pick<AxiosInstance, 'get'>,
  siteId: string,
  trustedKeysJson: string | undefined,
  bundledRulePayload: Record<string, unknown>,
  bundledEngineVersion: string,
  appVersion: string,
  now = Date.now(),
) {
  const current = await inspectCurrentResources(http, siteId, now);
  const trustedKeys = parseTrustedResourceKeys(trustedKeysJson);
  const reference = current.rules as unknown as RuleSetReference;
  if (!isRecord(reference.evaluatorCompatibility)) throw new Error('AP_RULES_INVALID');

  const publishedRules = await readPackage(
    http,
    `/ap/rule-sets/${encodeURIComponent(reference.ruleSetId)}`,
    siteId,
    'RULES',
  );
  const rules = await verifyRuleSetPackage(
    publishedRules,
    reference,
    siteId,
    trustedKeys,
    bundledRulePayload,
    bundledEngineVersion,
    appVersion,
    now,
  );
  const contents = await verifyContentBundle(
    current.contents,
    siteId,
    trustedKeys,
    appVersion,
    now,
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

  const validUntil = Math.min(Date.parse(rules.validUntil), Date.parse(contents.validUntil));
  if (!Number.isFinite(validUntil) || now >= validUntil) {
    throw new Error('AP_RESOURCE_OUTSIDE_VALIDITY');
  }
  return {
    ruleSetId: rules.ruleSetId,
    ruleSetVersion: rules.version,
    parameters: publishedParameters(rules.payload.parametros),
    contentBundleId: contents.bundleId,
    contentVersion: contents.version,
    contentArtifactCount: contents.items.length,
    validUntil,
  };
}

/** Loads resources while FVL's signature and publication-approval profile is pending.
 * The running app keeps using its bundled motor; it does not activate an unverified rules payload.
 * Content structure, scope, validity, manifest/item digests and downloaded artifact digests remain checked.
 */
export async function loadCurrentResources(
  http: Pick<AxiosInstance, 'get'>,
  siteId: string,
  trustPolicy: ResourceTrustPolicy,
  trustedKeysJson: string | undefined,
  bundledRulePayload: Record<string, unknown>,
  bundledEngineVersion: string,
  appVersion: string,
  now = Date.now(),
) {
  if (trustPolicy === 'signed') {
    return loadVerifiedCurrentResources(
      http,
      siteId,
      trustedKeysJson,
      bundledRulePayload,
      bundledEngineVersion,
      appVersion,
      now,
    );
  }

  const current = await inspectCurrentResources(http, siteId, now);
  const reference = current.rules as unknown as RuleSetReference;
  // HU-34 (FD Q1B): parámetros publicados verificados por huella; un fallo conserva los vigentes.
  let parameters: PublishedParameters | null = null;
  let parametersError: string | null = null;
  try {
    parameters = await extractPublishedParameters(
      await readPackage(
        http,
        `/ap/rule-sets/${encodeURIComponent(reference.ruleSetId)}`,
        siteId,
        'RULES',
      ),
      reference,
      siteId,
    );
  } catch (error) {
    parametersError =
      error instanceof Error ? error.message.split(':')[0]! : 'AP_PARAMETERS_INVALID';
  }
  const contents = await verifyContentBundle(
    current.contents,
    siteId,
    new Map(),
    appVersion,
    now,
    false,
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

  const validUntil = Math.min(Date.parse(reference.validUntil), Date.parse(contents.validUntil));
  if (!Number.isFinite(validUntil) || now >= validUntil) {
    throw new Error('AP_RESOURCE_OUTSIDE_VALIDITY');
  }
  return {
    ruleSetId: reference.ruleSetId,
    ruleSetVersion: bundledEngineVersion,
    parameters,
    ...(parametersError ? { parametersError } : {}),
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
