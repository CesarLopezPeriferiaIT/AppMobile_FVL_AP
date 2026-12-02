/**
 * Checks the server session at launch and reports whether the app can sync.
 * It never sends the user to the login nor deletes anything: without network
 * or with a rejected refresh it only reports 'reauth-required'.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { SyncStatus } from '../domain/auth-types';
import { isExpired, needsRefresh } from '../domain/session-rules';
import type { RefreshOutcome } from './refresh-session';
import type { TokenStore } from './ports';

export type RestoreSessionDeps = {
  readonly tokenStore: TokenStore;
  readonly refresh: () => Promise<RefreshOutcome>;
  readonly now: () => number;
};

export const restoreSession =
  ({ tokenStore, refresh, now }: RestoreSessionDeps) =>
  async (): Promise<SyncStatus> => {
    const stored = await tokenStore.load();
    if (!stored) {
      return 'reauth-required';
    }
    if (!needsRefresh(stored, now())) {
      return 'sync-ok';
    }
    if (!stored.refreshToken) {
      return isExpired(stored, now()) ? 'reauth-required' : 'sync-ok';
    }
    const outcome = await refresh();
    if (outcome === 'refreshed') {
      return 'sync-ok';
    }
    // Sin red el token aún vigente sigue sirviendo; un refresh rechazado o un token vencido no.
    return outcome === 'unavailable' && !isExpired(stored, now()) ? 'sync-ok' : 'reauth-required';
  };
