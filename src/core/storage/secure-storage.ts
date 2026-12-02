/**
 * Thin adapter over the system secure store (Keychain on iOS, Keystore on Android).
 * Every failure is reported as an AppError with code 'storage'.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import * as SecureStore from 'expo-secure-store';

import { createAppError, isAppError, type AppError } from '../errors/app-error';

export type SecureStorage = {
  readonly getItem: (key: string) => Promise<string | null>;
  readonly setItem: (key: string, value: string) => Promise<void>;
  readonly deleteItem: (key: string) => Promise<void>;
};

// THIS_DEVICE_ONLY evita que los valores viajen a otro equipo al restaurar un respaldo.
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export const asStorageError = (error: unknown): AppError =>
  isAppError(error) ? error : createAppError('storage', 'Secure storage failed');

const guarded = async <T>(operation: () => Promise<T>): Promise<T> => {
  try {
    return await operation();
  } catch (error) {
    throw asStorageError(error);
  }
};

export const secureStorage: SecureStorage = {
  getItem: (key) => guarded(() => SecureStore.getItemAsync(key, OPTIONS)),
  setItem: (key, value) => guarded(() => SecureStore.setItemAsync(key, value, OPTIONS)),
  deleteItem: (key) => guarded(() => SecureStore.deleteItemAsync(key, OPTIONS)),
};
