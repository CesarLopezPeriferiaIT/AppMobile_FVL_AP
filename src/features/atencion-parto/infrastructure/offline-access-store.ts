/**
 * Último acceso sin conexión autorizado, guardado en el almacenamiento seguro del equipo (Keystore o
 * Keychain) para que sobreviva al cierre de la app. No contiene datos clínicos ni credenciales: solo el
 * contexto de la sesión y el permiso firmado, que se vuelve a verificar cada vez que se recupera.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */

import { isNonBlankString, isRecord } from '../../../core/network/api-envelope';
import type { SecureStorage } from '../../../core/storage/secure-storage';
import type { ApSessionContext } from '../../authentication/infrastructure/ap-session-client';

const STORAGE_KEY = 'fvl.ap.offline-access';

export type StoredOfflineAccess = {
  readonly context: ApSessionContext;
  /** Vigencia de los contenidos publicados con que se autorizó. */
  readonly validUntil: number;
  /** Última hora del equipo en que se usó: impide revivir el permiso atrasando el reloj. */
  readonly lastSeenAt: number;
};

export type OfflineAccessStore = {
  readonly load: () => Promise<StoredOfflineAccess | null>;
  readonly save: (access: StoredOfflineAccess) => Promise<void>;
  readonly clear: () => Promise<void>;
};

const parse = (body: string | null): StoredOfflineAccess | null => {
  if (!body) return null;
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return null;
  }
  if (!isRecord(value) || !isRecord(value.context)) return null;
  const { context, validUntil, lastSeenAt } = value;
  if (
    !isNonBlankString(context.subject) ||
    !isNonBlankString(context.siteId) ||
    !isNonBlankString(context.scopeHash) ||
    !isRecord(context.offlinePermit) ||
    !Number.isFinite(validUntil) ||
    !Number.isFinite(lastSeenAt)
  )
    return null;
  return value as unknown as StoredOfflineAccess;
};

export const createOfflineAccessStore = (storage: SecureStorage): OfflineAccessStore => {
  // En orden: un borrado pedido después de guardar siempre gana.
  let queue: Promise<unknown> = Promise.resolve();
  const inOrder = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = queue.then(operation, operation);
    queue = result.catch(() => undefined);
    return result;
  };
  return {
    load: () => inOrder(async () => parse(await storage.getItem(STORAGE_KEY))),
    save: (access) => inOrder(() => storage.setItem(STORAGE_KEY, JSON.stringify(access))),
    clear: () => inOrder(() => storage.deleteItem(STORAGE_KEY)),
  };
};
