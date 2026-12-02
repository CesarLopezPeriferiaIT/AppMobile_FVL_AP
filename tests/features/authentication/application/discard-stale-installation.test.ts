/**
 * Tests for discarding the data a previous installation left in the Keychain, including the
 * legacy password and the API key.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { discardStaleInstallation } from '../../../../src/features/authentication/application/discard-stale-installation';
import {
  createFakeLegacyCredential,
  createFakeInstallationKey,
  createFakeLocalData,
  createFakeMarker,
  createFakePinStore,
  createFakeTokenStore,
  createFakeUserStore,
  tokens,
  USER,
  verifierFor,
} from '../../../support/fakes';

const setup = (markerPresent: boolean, withData: boolean) => {
  const marker = createFakeMarker(markerPresent);
  const tokenStore = createFakeTokenStore(withData ? tokens() : null);
  const userStore = createFakeUserStore(
    withData ? { user: USER, lastServerValidationAt: 1 } : null,
  );
  const pinStore = createFakePinStore({ verifier: withData ? verifierFor('4831') : null });
  const localData = createFakeLocalData();
  const legacyCredential = createFakeLegacyCredential(withData);
  const installationKey = createFakeInstallationKey(withData ? 'api-key-anterior' : null);
  const deps = {
    marker,
    tokenStore,
    userStore,
    pinStore,
    legacyCredential,
    installationKey,
    localData,
  };
  return { run: discardStaleInstallation(deps), deps, ...deps };
};

describe('discardStaleInstallation', () => {
  it('erases session, PIN and user left by a previous installation, then writes the marker', async () => {
    const s = setup(false, true);
    expect(await s.run()).toBe(true);
    expect(s.tokenStore.current()).toBeNull();
    expect(s.userStore.current()).toBeNull();
    expect(s.pinStore.current().verifier).toBeNull();
    expect(s.localData.clearAll).toHaveBeenCalledTimes(1);
    expect(s.legacyCredential.raw()).toBeNull();
    expect(s.installationKey.raw()).toBeNull();
    expect(s.marker.present()).toBe(true);
  });

  it('keeps everything on a normal launch (marker present)', async () => {
    const s = setup(true, true);
    expect(await s.run()).toBe(false);
    expect(s.tokenStore.current()).not.toBeNull();
    expect(s.pinStore.current().verifier).not.toBeNull();
    expect(s.legacyCredential.raw()).not.toBeNull();
    expect(s.installationKey.raw()).toBe('api-key-anterior');
    expect(s.localData.clearAll).not.toHaveBeenCalled();
  });

  it('erases the local database and its key even without a leftover session', async () => {
    const s = setup(false, false);
    expect(await s.run()).toBe(false);
    // La base ya no existe en iOS, pero la llave sigue en el Keychain.
    expect(s.localData.clearAll).toHaveBeenCalledTimes(1);
    expect(s.marker.present()).toBe(true);
  });

  it('does not write the marker when erasing the local database fails', async () => {
    const s = setup(false, false);
    s.localData.clearAll.mockRejectedValueOnce(new Error('database busy'));
    await expect(s.run()).rejects.toThrow('database busy');
    expect(s.marker.present()).toBe(false);
  });

  it('erases a leftover API key even when nothing else was left', async () => {
    const s = setup(false, false);
    const installationKey = createFakeInstallationKey('api-key-anterior');
    expect(await discardStaleInstallation({ ...s.deps, installationKey })()).toBe(false);
    expect(installationKey.raw()).toBeNull();
  });

  it.each(['tokens', 'user', 'PIN'] as const)('treats leftover %s alone as stale', async (only) => {
    const marker = createFakeMarker(false);
    const tokenStore = createFakeTokenStore(only === 'tokens' ? tokens() : null);
    const userStore = createFakeUserStore(
      only === 'user' ? { user: USER, lastServerValidationAt: 1 } : null,
    );
    const pinStore = createFakePinStore({ verifier: only === 'PIN' ? verifierFor('1') : null });
    const legacyCredential = createFakeLegacyCredential();
    const run = discardStaleInstallation({
      marker,
      tokenStore,
      userStore,
      pinStore,
      legacyCredential,
      installationKey: createFakeInstallationKey(),
      localData: createFakeLocalData(),
    });
    expect(await run()).toBe(true);
    expect(
      tokenStore.current() ??
        userStore.current() ??
        pinStore.current().verifier ??
        legacyCredential.raw(),
    ).toBeNull();
  });

  it('always erases the password left by older versions, even with nothing else left', async () => {
    const legacyCredential = createFakeLegacyCredential(true);
    const run = discardStaleInstallation({
      ...setup(false, false).deps,
      legacyCredential,
    });
    expect(await run()).toBe(false);
    expect(legacyCredential.raw()).toBeNull();
  });

  it('does not write the marker when erasing fails, so the next launch retries', async () => {
    const s = setup(false, true);
    const run = discardStaleInstallation({
      ...s.deps,
      pinStore: {
        ...s.pinStore,
        clear: async () => {
          throw new Error('keychain unavailable');
        },
      },
    });
    await expect(run()).rejects.toThrow('keychain unavailable');
    expect(s.marker.present()).toBe(false);
  });
});
