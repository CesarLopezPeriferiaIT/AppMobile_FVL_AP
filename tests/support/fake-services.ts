/**
 * Fully stubbed AuthServices for presentation tests: every use case is a
 * jest.fn with a harmless default that each test overrides.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { create } from 'axios';

import type { AuthServices } from '../../src/features/authentication/infrastructure/auth-services';
import type { SignInOutcome } from '../../src/features/authentication/application/sign-in-with-email-code';
import { USER } from './fakes';

const SIGNED_IN: SignInOutcome = { kind: 'signed-in', user: USER };

export const fakeServices = (overrides: Partial<AuthServices> = {}): AuthServices => ({
  bootstrap: jest.fn(async () => ({ status: 'unauthenticated' as const, user: null })),
  checkSync: jest.fn(async () => 'sync-ok' as const),
  enrollPin: jest.fn(async () => ({ kind: 'enrolled' as const })),
  unlockWithPin: jest.fn(async () => ({ kind: 'unlocked' as const })),
  signOut: jest.fn(async () => ({ kind: 'signed-out' as const, revocation: Promise.resolve() })),
  subscribeSyncStatus: jest.fn(() => () => undefined),
  httpClient: create(),
  loadApSession: jest.fn(async () => ({ kind: 'unavailable' as const })),
  syncSession: jest.fn(async () => 'skipped' as const),
  onSyncTrigger: jest.fn(() => () => undefined),
  syncOutbox: jest.fn(async () => null),
  ensureInstallation: jest.fn(async () => undefined),
  requestEmailCode: jest.fn(async () => undefined),
  startEmailSignIn: jest.fn(async () => ({ kind: 'code-sent' as const })),
  signInWithEmailCode: jest.fn(async () => SIGNED_IN),
  catalog: {
    roles: jest.fn(async () => []),
    departments: jest.fn(async () => []),
    municipalities: jest.fn(async () => []),
  },
  registerAccount: jest.fn(async () => undefined),
  confirmEmail: jest.fn(async () => undefined),
  ...overrides,
});
