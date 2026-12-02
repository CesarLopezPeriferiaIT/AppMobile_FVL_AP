/**
 * On the first launch of an installation, erases what a previous one left in the Keychain
 * and the local database, then writes the installation marker.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type {
  EnrolledUserStore,
  InstallationMarker,
  LocalDataStore,
  PinStore,
  TokenStore,
} from './ports';

export type DiscardStaleInstallationDeps = {
  readonly marker: InstallationMarker;
  readonly tokenStore: TokenStore;
  readonly userStore: EnrolledUserStore;
  readonly pinStore: PinStore;
  readonly legacyCredential: { readonly clear: () => Promise<void> };
  readonly installationKey: { readonly clear: () => Promise<void> };
  readonly localData: LocalDataStore;
};

// Devuelve si encontró y borró datos de otra instalación.
export const discardStaleInstallation =
  ({
    marker,
    tokenStore,
    userStore,
    pinStore,
    legacyCredential,
    installationKey,
    localData,
  }: DiscardStaleInstallationDeps) =>
  async (): Promise<boolean> => {
    if (await marker.exists()) {
      return false;
    }
    const [tokens, enrolled, verifier] = await Promise.all([
      tokenStore.load(),
      userStore.load(),
      pinStore.loadVerifier(),
    ]);
    const stale = tokens !== null || enrolled !== null || verifier !== null;
    if (stale) {
      await Promise.all([tokenStore.clear(), userStore.clear(), pinStore.clear()]);
    }
    // Siempre: la contraseña, la API Key y la llave de la base sobreviven en el Keychain.
    await Promise.all([legacyCredential.clear(), installationKey.clear(), localData.clearAll()]);
    // El marcador se escribe al final: si el borrado falla, el próximo arranque lo reintenta.
    await marker.create();
    return stale;
  };
