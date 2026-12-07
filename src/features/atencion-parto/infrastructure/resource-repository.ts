import { isAxiosError, type AxiosInstance } from 'axios';
import { isRecord, isNonBlankString } from '../../../core/network/api-envelope';

// The institutional publication and verification format is pending D-04/D-06.
// A manifest alone never grants permission to evaluate clinical captures.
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
  const { data: body } = await http.get<unknown>(path, { params: { siteId } }).catch((error: unknown) => {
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
  if (resource.siteId !== siteId || !isNonBlankString(resource[idField]) ||
      !isNonBlankString(resource.version) || !Number.isFinite(from) ||
      !Number.isFinite(until) || from >= until) {
    throw new Error(`AP_${kind}_INVALID`);
  }
  if (now < from || now >= until) throw new Error(`AP_${kind}_OUTSIDE_VALIDITY`);
  return resource;
}

/** Online discovery. These responses are inputs to verification, not trusted resources. */
export async function inspectCurrentResources(
  http: Pick<AxiosInstance, 'get'>,
  siteId: string,
  now = Date.now(),
) {
  const rules = await readCurrent(http, '/ap/rule-sets/current', 'ruleSetId', 'RULES', siteId, now);
  const contents = await readCurrent(
    http, '/ap/content-bundles/current', 'bundleId', 'CONTENTS', siteId, now,
  );
  return { rules, contents };
}
