/**
 * Persists the user tokens in the system secure store.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { asStorageError, type SecureStorage } from '../../../core/storage/secure-storage';
import type { TokenStore } from '../application/ports';

const ACCESS_TOKEN_KEY = 'fvl.auth.access-token';
const REFRESH_TOKEN_KEY = 'fvl.auth.refresh-token';
const EXPIRES_AT_KEY = 'fvl.auth.expires-at';

const clearAll = (storage: SecureStorage): Promise<unknown> =>
  Promise.all([
    storage.deleteItem(ACCESS_TOKEN_KEY),
    storage.deleteItem(REFRESH_TOKEN_KEY),
    storage.deleteItem(EXPIRES_AT_KEY),
  ]);

// Cada valor va en su propia llave: el almacén seguro limita el tamaño por valor y un JWT puede acercarse al límite.
export const createSecureTokenStore = (storage: SecureStorage): TokenStore => ({
  load: async () => {
    try {
      const [accessToken, refreshToken, expiresAtRaw] = await Promise.all([
        storage.getItem(ACCESS_TOKEN_KEY),
        storage.getItem(REFRESH_TOKEN_KEY),
        storage.getItem(EXPIRES_AT_KEY),
      ]);
      const expiresAt = Number(expiresAtRaw);
      if (!accessToken || expiresAtRaw === null || Number.isNaN(expiresAt)) {
        return null;
      }
      return { accessToken, refreshToken, expiresAt };
    } catch (error) {
      throw asStorageError(error);
    }
  },

  // expiresAt se borra primero y se escribe al final: un guardado a medias se lee como "sin sesión".
  save: async (tokens) => {
    try {
      await storage.deleteItem(EXPIRES_AT_KEY);
      await storage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
      if (tokens.refreshToken) {
        await storage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
      } else {
        await storage.deleteItem(REFRESH_TOKEN_KEY);
      }
      await storage.setItem(EXPIRES_AT_KEY, String(tokens.expiresAt));
    } catch (error) {
      await clearAll(storage).catch(() => undefined);
      throw asStorageError(error);
    }
  },

  clear: async () => {
    try {
      await clearAll(storage);
    } catch (error) {
      throw asStorageError(error);
    }
  },
});
