/**
 * Renews the server session when a sync trigger fires, only if it is needed:
 * the app is marked reauth-required or the token is about to expire.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { SyncStatus } from '../domain/auth-types';
import { needsRefresh } from '../domain/session-rules';
import type { RefreshOutcome } from './refresh-session';
import type { TokenStore } from './ports';

export type SessionSyncOutcome = RefreshOutcome | 'skipped';

export type SyncSessionDeps = {
  readonly tokenStore: TokenStore;
  readonly refresh: () => Promise<RefreshOutcome>;
  readonly now: () => number;
};

export const syncSessionIfNeeded =
  ({ tokenStore, refresh, now }: SyncSessionDeps) =>
  async (current: SyncStatus): Promise<SessionSyncOutcome> => {
    const stored = await tokenStore.load();
    // Sin tokens no hay nada que renovar: solo las credenciales reabren la sesión.
    if (!stored || (current === 'sync-ok' && !needsRefresh(stored, now()))) {
      return 'skipped';
    }
    return refresh();
  };
