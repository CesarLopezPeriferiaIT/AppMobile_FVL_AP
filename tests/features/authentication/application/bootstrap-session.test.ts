/**
 * Tests for the launch decision made only from what is stored on the device.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { bootstrapSession } from '../../../../src/features/authentication/application/bootstrap-session';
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

const enrolled = { user: USER, lastServerValidationAt: 1 };

describe('bootstrapSession', () => {
  it('starts locked with an enrolled user and PIN, whatever the token or network', async () => {
    const run = bootstrapSession({
      marker: createFakeMarker(),
      localData: createFakeLocalData(),
      legacyCredential: createFakeLegacyCredential(),
      installationKey: createFakeInstallationKey(),
      tokenStore: createFakeTokenStore(),
      userStore: createFakeUserStore(enrolled),
      pinStore: createFakePinStore({ verifier: verifierFor('4831') }),
    });
    expect(await run()).toEqual({ status: 'locked', user: USER });
  });

  it('is unauthenticated without PIN but keeps the known user for the login', async () => {
    const run = bootstrapSession({
      marker: createFakeMarker(),
      localData: createFakeLocalData(),
      legacyCredential: createFakeLegacyCredential(),
      installationKey: createFakeInstallationKey(),
      tokenStore: createFakeTokenStore(),
      userStore: createFakeUserStore(enrolled),
      pinStore: createFakePinStore(),
    });
    expect(await run()).toEqual({ status: 'unauthenticated', user: USER });
  });

  it('is locked with the device PIN, which belongs to no user', async () => {
    const run = bootstrapSession({
      marker: createFakeMarker(),
      localData: createFakeLocalData(),
      legacyCredential: createFakeLegacyCredential(),
      installationKey: createFakeInstallationKey(),
      tokenStore: createFakeTokenStore(),
      userStore: createFakeUserStore(enrolled),
      pinStore: createFakePinStore({ verifier: verifierFor('4831') }),
    });
    expect((await run()).status).toBe('locked');
  });

  it('is unauthenticated with nothing stored', async () => {
    const run = bootstrapSession({
      marker: createFakeMarker(),
      localData: createFakeLocalData(),
      legacyCredential: createFakeLegacyCredential(),
      installationKey: createFakeInstallationKey(),
      tokenStore: createFakeTokenStore(),
      userStore: createFakeUserStore(),
      pinStore: createFakePinStore({ verifier: verifierFor('4831') }),
    });
    expect(await run()).toEqual({ status: 'unauthenticated', user: null });
  });

  it('starts unauthenticated after a reinstall even if the Keychain kept the old PIN', async () => {
    const marker = createFakeMarker(false);
    const userStore = createFakeUserStore(enrolled);
    const pinStore = createFakePinStore({ verifier: verifierFor('4831') });
    const tokenStore = createFakeTokenStore(tokens());
    const localData = createFakeLocalData();
    const legacyCredential = createFakeLegacyCredential(true);
    const installationKey = createFakeInstallationKey('api-key-anterior');
    const run = bootstrapSession({
      marker,
      tokenStore,
      userStore,
      pinStore,
      legacyCredential,
      installationKey,
      localData,
    });
    expect(await run()).toEqual({ status: 'unauthenticated', user: null });
    expect(tokenStore.current()).toBeNull();
    expect(legacyCredential.raw()).toBeNull();
    expect(installationKey.raw()).toBeNull();
    expect(localData.clearAll).toHaveBeenCalledTimes(1);
    expect(marker.present()).toBe(true);
  });
});
