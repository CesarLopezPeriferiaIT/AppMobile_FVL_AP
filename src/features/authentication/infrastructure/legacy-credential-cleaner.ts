/**
 * Erases the password stored by older versions of the app.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { asStorageError, type SecureStorage } from '../../../core/storage/secure-storage';

const LEGACY_CREDENTIAL_KEY = 'fvl.auth.credential';

export const createLegacyCredentialCleaner = (
  storage: SecureStorage,
): { readonly clear: () => Promise<void> } => ({
  clear: async () => {
    try {
      await storage.deleteItem(LEGACY_CREDENTIAL_KEY);
    } catch (error) {
      throw asStorageError(error);
    }
  },
});
