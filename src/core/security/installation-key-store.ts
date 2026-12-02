/**
 * Keeps the API key issued to this installation in the secure store.
 * It never goes into environment variables or project files.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { SecureStorage } from '../storage/secure-storage';

const INSTALLATION_KEY_NAME = 'fvl.installation-api-key';

export type InstallationKeyStore = {
  readonly load: () => Promise<string | null>;
  readonly save: (key: string) => Promise<void>;
  readonly clear: () => Promise<void>;
};

export const createInstallationKeyStore = (storage: SecureStorage): InstallationKeyStore => ({
  load: () => storage.getItem(INSTALLATION_KEY_NAME),
  save: (key) => storage.setItem(INSTALLATION_KEY_NAME, key),
  clear: () => storage.deleteItem(INSTALLATION_KEY_NAME),
});
