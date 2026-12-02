/**
 * Decides the first screen at launch from the device data only: with an enrolled user and PIN
 * the app starts locked, even offline.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { AuthUser } from '../domain/auth-types';
import {
  discardStaleInstallation,
  type DiscardStaleInstallationDeps,
} from './discard-stale-installation';

export type BootstrapState = {
  readonly status: 'locked' | 'unauthenticated';
  readonly user: AuthUser | null;
};

export type BootstrapSessionDeps = DiscardStaleInstallationDeps;

export const bootstrapSession =
  (deps: BootstrapSessionDeps) => async (): Promise<BootstrapState> => {
    const { userStore, pinStore } = deps;
    await discardStaleInstallation(deps)();
    const [enrolled, verifier] = await Promise.all([userStore.load(), pinStore.loadVerifier()]);
    const user = enrolled?.user ?? null;
    return { status: user && verifier ? 'locked' : 'unauthenticated', user };
  };
