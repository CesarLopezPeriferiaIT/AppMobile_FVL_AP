/**
 * UI state of the session. Tokens and PIN are never kept here: the
 * secure store is the only place that holds them.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { create } from 'zustand';

import type { AuthStatus, AuthUser, SyncStatus } from '../domain/auth-types';

export type LoginReason = 'pin-blocked' | 'pin-expired' | 'offline-expired' | 'session-invalid';

export type LoginRequest = {
  readonly reason: LoginReason | null;
  readonly fromPin?: boolean;
};

const STANDARD_LOGIN: LoginRequest = { reason: null, fromPin: false };

type AuthState = {
  readonly status: AuthStatus;
  readonly syncStatus: SyncStatus;
  readonly user: AuthUser | null;
  readonly misconfiguredVariable: string | null;
  readonly login: LoginRequest;
  readonly setStatus: (status: AuthStatus) => void;
  readonly setSyncStatus: (syncStatus: SyncStatus) => void;
  readonly setUser: (user: AuthUser | null) => void;
  readonly setMisconfigured: (variable: string) => void;
  readonly openLogin: (request?: Partial<LoginRequest>) => void;
  readonly finishLogin: (status: AuthStatus, user: AuthUser) => void;
  readonly resetSession: () => void;
};

export const useAuthStore = create<AuthState>()((set) => ({
  status: 'checking',
  syncStatus: 'sync-ok',
  user: null,
  misconfiguredVariable: null,
  login: STANDARD_LOGIN,
  setStatus: (status) => set({ status }),
  setSyncStatus: (syncStatus) => set({ syncStatus }),
  setUser: (user) => set({ user }),
  setMisconfigured: (variable) => set({ status: 'misconfigured', misconfiguredVariable: variable }),
  openLogin: (request = {}) =>
    set({ status: 'unauthenticated', login: { ...STANDARD_LOGIN, ...request } }),
  finishLogin: (status, user) =>
    set({ status, user, syncStatus: 'sync-ok', login: STANDARD_LOGIN }),
  resetSession: () =>
    set({ status: 'unauthenticated', user: null, syncStatus: 'sync-ok', login: STANDARD_LOGIN }),
}));
