/**
 * Client that obtains the AP session context.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { isAxiosError, type AxiosInstance } from 'axios';

import { isNonBlankString, isRecord } from '../../../core/network/api-envelope';
import type { RefreshOutcome } from '../application/refresh-session';

export interface ApSessionContext {
  readonly subject: string;
  readonly siteId: string;
  /** Uniform AP feature list retained for wire compatibility; it is not an access grant. */
  readonly capabilities: readonly string[];
  readonly scopeHash: string;
  readonly compatibility: { readonly sessionContractVersion: 1 };
  readonly offlinePermit?: {
    readonly keyId: string;
    readonly issuedAt: number;
    readonly expiresAt: number;
    readonly signature: string;
  };
}

type Failure =
  'reauth-required' | 'forbidden' | 'installation-revoked' | 'unavailable' | 'invalid-response';

export type ApSessionResult =
  | { readonly kind: 'authorized' | 'scope-changed'; readonly context: ApSessionContext }
  | { readonly kind: Failure };

const parseContext = (body: unknown): ApSessionContext | null => {
  if (!isRecord(body) || body.error !== false || body.code !== 'OK' || !isRecord(body.data)) {
    return null;
  }
  const { subject, siteId, capabilities, scopeHash, compatibility } = body.data;
  if (
    !isNonBlankString(subject) ||
    !isNonBlankString(siteId) ||
    !Array.isArray(capabilities) ||
    !capabilities.every(isNonBlankString) ||
    typeof scopeHash !== 'string' ||
    !/^[0-9a-f]{64}$/.test(scopeHash) ||
    !isRecord(compatibility) ||
    compatibility.sessionContractVersion !== 1
  ) {
    return null;
  }
  const permit = body.data.offlinePermit;
  const offlinePermit = isRecord(permit) &&
    isNonBlankString(permit.keyId) && typeof permit.issuedAt === 'number' &&
    typeof permit.expiresAt === 'number' && typeof permit.signature === 'string'
    ? { keyId: permit.keyId, issuedAt: permit.issuedAt, expiresAt: permit.expiresAt, signature: permit.signature }
    : undefined;
  return { subject, siteId, capabilities, scopeHash, compatibility: { sessionContractVersion: 1 },
    ...(offlinePermit ? { offlinePermit } : {}) };
};

const classifyFailure = (error: unknown): Failure => {
  if (!isAxiosError(error)) return 'invalid-response';
  const response = error.response;
  if (!response || response.status === 429 || response.status >= 500) return 'unavailable';
  const { data, status } = response;
  if (!isRecord(data) || data.error !== true) return 'invalid-response';
  if (status === 401 && data.code === 'AUTH_REQUIRED') return 'reauth-required';
  if (status === 403 && data.code === 'INSTALLATION_KEY_REVOKED') return 'installation-revoked';
  if (status === 403 && data.code === 'FORBIDDEN') return 'forbidden';
  return 'invalid-response';
};

export const createApSessionClient = (
  http: Pick<AxiosInstance, 'get'>,
  refreshSession: () => Promise<RefreshOutcome>,
) => {
  const load = async (previousScopeHash?: string): Promise<ApSessionResult> => {
    try {
      const response = await http.get<unknown>('/ap/session');
      const context = parseContext(response.data);
      if (!context) return { kind: 'invalid-response' };
      const scopeChanged =
        previousScopeHash !== undefined && previousScopeHash !== context.scopeHash;
      return { kind: scopeChanged ? 'scope-changed' : 'authorized', context };
    } catch (error) {
      return { kind: classifyFailure(error) };
    }
  };

  return async (previousScopeHash?: string): Promise<ApSessionResult> => {
    const initial = await load(previousScopeHash);
    if (initial.kind !== 'reauth-required') return initial;
    const refresh = await refreshSession().catch((): RefreshOutcome => 'unavailable');
    if (refresh === 'refreshed') return load(previousScopeHash);
    return { kind: refresh === 'unavailable' ? 'unavailable' : 'reauth-required' };
  };
};
