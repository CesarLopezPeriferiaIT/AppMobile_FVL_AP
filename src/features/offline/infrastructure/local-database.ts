/**
 * Lifecycle of the single encrypted connection: opens it lazily (key, SQLCipher
 * check, WAL, migrations) and erases the database together with its key.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createAppError } from '../../../core/errors/app-error';
import { asStorageError } from '../../../core/storage/secure-storage';
import { isValidDatabaseKey, type DatabaseKeyStore } from './database-key-store';
import { runMigrations, type Migration } from './migrations';
import type { SqlDatabase, SqlDriver } from './sql-database';

export const LOCAL_DATABASE_NAME = 'fvl-offline.db';

export type LocalDatabase = {
  readonly get: () => Promise<SqlDatabase>;
  readonly clearAll: () => Promise<void>;
};

export type LocalDatabaseDeps = {
  readonly driver: SqlDriver;
  readonly keyStore: DatabaseKeyStore;
  readonly migrations: readonly Migration[];
  readonly now: () => number;
  readonly name?: string;
};

const closeQuietly = (database: SqlDatabase): Promise<void> =>
  database.close().catch(() => undefined);

// SQLite sin SQLCipher ignora `PRAGMA key` en silencio: sin esta comprobación se guardaría todo en claro.
const ensureCipher = async (database: SqlDatabase): Promise<void> => {
  const row = await database.first<{ readonly cipher_version: string | null }>(
    'PRAGMA cipher_version',
  );
  if (!row?.cipher_version) {
    throw createAppError('storage', 'SQLCipher is not available in this build');
  }
};

// Con la llave equivocada o el archivo dañado, la primera lectura falla ("file is not a database").
const canRead = (database: SqlDatabase): Promise<boolean> =>
  database.first('SELECT count(*) AS total FROM sqlite_master').then(
    () => true,
    () => false,
  );

const applyKey = async (database: SqlDatabase, key: string): Promise<void> => {
  // PRAGMA no admite parámetros: la llave se valida antes de interpolarla y nunca se registra.
  if (!isValidDatabaseKey(key)) {
    throw createAppError('storage', 'Invalid database key');
  }
  await database.exec(`PRAGMA key = "x'${key}'"`);
};

export const createLocalDatabase = ({
  driver,
  keyStore,
  migrations,
  now,
  name = LOCAL_DATABASE_NAME,
}: LocalDatabaseDeps): LocalDatabase => {
  let opening: Promise<SqlDatabase> | null = null;

  const unlock = async (): Promise<SqlDatabase | null> => {
    const database = await driver.open(name);
    try {
      await ensureCipher(database);
      await applyKey(database, await keyStore.loadOrCreate());
    } catch (error) {
      await closeQuietly(database);
      throw error;
    }
    if (await canRead(database)) {
      return database;
    }
    await closeQuietly(database);
    return null;
  };

  // PENDIENTE (arquitecto): una base que la llave no abre es irrecuperable; se recrea vacía para seguir trabajando.
  const recreate = async (): Promise<SqlDatabase> => {
    await driver.remove(name);
    await keyStore.clear();
    const fresh = await unlock();
    if (!fresh) {
      throw createAppError('storage', 'The local database could not be opened');
    }
    return fresh;
  };

  const openAndPrepare = async (): Promise<SqlDatabase> => {
    const database = (await unlock()) ?? (await recreate());
    try {
      await database.exec('PRAGMA journal_mode = WAL');
      await database.exec('PRAGMA foreign_keys = ON');
      await runMigrations(database, migrations, now);
      return database;
    } catch (error) {
      await closeQuietly(database);
      throw error;
    }
  };

  return {
    get: () => {
      opening ??= openAndPrepare().catch((error: unknown) => {
        opening = null;
        throw asStorageError(error);
      });
      return opening;
    },
    clearAll: async () => {
      const current = opening;
      opening = null;
      const database = current ? await current.catch(() => null) : null;
      try {
        if (database) {
          await database.close();
        }
        if (await driver.exists(name)) {
          await driver.remove(name);
        }
        await keyStore.clear();
      } catch (error) {
        throw asStorageError(error);
      }
    },
  };
};
