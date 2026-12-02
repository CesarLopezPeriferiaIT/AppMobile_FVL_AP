/**
 * Encryption key of the local database: 32 random bytes from expo-crypto,
 * kept in hex in the secure store. It is never derived from the PIN, which has
 * only 10,000 combinations and changes with the user.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { getRandomBytesAsync } from 'expo-crypto';

import type { SecureStorage } from '../../../core/storage/secure-storage';

export type DatabaseKeyStore = {
  readonly loadOrCreate: () => Promise<string>;
  readonly clear: () => Promise<void>;
};

export const DATABASE_KEY_STORAGE_KEY = 'fvl.offline.db-key';
const KEY_BYTES = 32;
const KEY_PATTERN = /^[0-9a-f]{64}$/;

export const isValidDatabaseKey = (value: string): boolean => KEY_PATTERN.test(value);

const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

export const createDatabaseKeyStore = (
  storage: SecureStorage,
  randomBytes: (count: number) => Promise<Uint8Array> = getRandomBytesAsync,
): DatabaseKeyStore => ({
  loadOrCreate: async () => {
    const stored = await storage.getItem(DATABASE_KEY_STORAGE_KEY);
    if (stored !== null && isValidDatabaseKey(stored)) {
      return stored;
    }
    // Una llave ausente o dañada no abre la base existente; la apertura se encarga de recrearla.
    const key = toHex(await randomBytes(KEY_BYTES));
    await storage.setItem(DATABASE_KEY_STORAGE_KEY, key);
    return key;
  },
  clear: () => storage.deleteItem(DATABASE_KEY_STORAGE_KEY),
});
