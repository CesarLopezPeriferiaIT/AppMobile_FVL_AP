/**
 * Tests for the encrypted connection lifecycle: SQLCipher check, raw key,
 * WAL, migrations, recreating an unreadable database and erasing everything.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  createDatabaseKeyStore,
  DATABASE_KEY_STORAGE_KEY,
} from '../../../../src/features/offline/infrastructure/database-key-store';
import {
  createLocalDatabase,
  LOCAL_DATABASE_NAME,
} from '../../../../src/features/offline/infrastructure/local-database';
import { OFFLINE_MIGRATIONS } from '../../../../src/features/offline/infrastructure/offline-migrations';
import type { SqlDriver } from '../../../../src/features/offline/infrastructure/sql-database';
import { createFakeSecureStorage } from '../../../support/fakes';
import { sequentialBytes } from '../../../support/offline-fakes';
import { createSqliteDouble, type SqliteDouble } from '../../../support/sqlite-double';

const setup = (double: SqliteDouble = createSqliteDouble(), driver: SqlDriver = double) => {
  const storage = createFakeSecureStorage();
  const database = createLocalDatabase({
    driver,
    keyStore: createDatabaseKeyStore(storage, sequentialBytes()),
    migrations: OFFLINE_MIGRATIONS,
    now: () => 1,
  });
  return { database, double, storage };
};

describe('createLocalDatabase', () => {
  it('opens once: checks SQLCipher, applies the raw key, enables WAL and migrates', async () => {
    const s = setup();
    const [first, second] = await Promise.all([s.database.get(), s.database.get()]);
    expect(first).toBe(second);
    const key = s.storage.values.get(DATABASE_KEY_STORAGE_KEY);
    expect(s.double.statements.slice(0, 5)).toEqual([
      'PRAGMA cipher_version',
      `PRAGMA key = "x'${key}'"`,
      'SELECT count(*) AS total FROM sqlite_master',
      'PRAGMA journal_mode = WAL',
      'PRAGMA foreign_keys = ON',
    ]);
    expect(s.double.fileKey(LOCAL_DATABASE_NAME)).toBe(key);
    expect(await first.first('SELECT COUNT(*) AS total FROM outbox')).toEqual({ total: 0 });
  });

  it('refuses to work unencrypted when the build has no SQLCipher', async () => {
    const s = setup(createSqliteDouble({ cipher: false }));
    await expect(s.database.get()).rejects.toMatchObject({
      code: 'storage',
      message: 'SQLCipher is not available in this build',
    });
    expect(s.double.statements.some((sql) => sql.startsWith('PRAGMA key'))).toBe(false);
    expect(s.double.openConnections()).toBe(0);
  });

  it('recreates an empty database with a new key when the stored key does not open it', async () => {
    const s = setup();
    const database = await s.database.get();
    await database.run(
      "INSERT INTO outbox (id, entity, operation, payload, idempotency_key, status, created_at, next_attempt_at) VALUES ('1', 'n', 'create', '{}', 'k', 'pending', 1, 1)",
    );
    const oldKey = s.storage.values.get(DATABASE_KEY_STORAGE_KEY);
    await database.close();
    s.double.corruptKey(LOCAL_DATABASE_NAME);

    const reopened = createLocalDatabase({
      driver: s.double,
      keyStore: createDatabaseKeyStore(s.storage, sequentialBytes(50)),
      migrations: OFFLINE_MIGRATIONS,
      now: () => 1,
    });
    const fresh = await reopened.get();
    expect(await fresh.first('SELECT COUNT(*) AS total FROM outbox')).toEqual({ total: 0 });
    expect(s.storage.values.get(DATABASE_KEY_STORAGE_KEY)).not.toBe(oldKey);
  });

  it('fails when even a recreated database cannot be read', async () => {
    const double = createSqliteDouble();
    const driver: SqlDriver = {
      ...double,
      open: async (name) => {
        const database = await double.open(name);
        double.corruptKey(name);
        return database;
      },
    };
    const s = setup(double, driver);
    // Cada apertura encuentra un archivo cifrado con otra llave, también la recreada.
    await expect(s.database.get()).rejects.toMatchObject({ code: 'storage' });
  });

  it('closes the connection and retries on the next call when a migration fails', async () => {
    const s = setup(createSqliteDouble({ failOn: (sql) => sql.startsWith('CREATE INDEX') }));
    await expect(s.database.get()).rejects.toMatchObject({ code: 'storage' });
    expect(s.double.openConnections()).toBe(0);
    await expect(s.database.get()).rejects.toMatchObject({ code: 'storage' });
  });

  it('erases the database and its key, and the next call starts empty', async () => {
    const s = setup();
    const database = await s.database.get();
    await database.run(
      "INSERT INTO outbox (id, entity, operation, payload, idempotency_key, status, created_at, next_attempt_at) VALUES ('1', 'n', 'create', '{}', 'k', 'pending', 1, 1)",
    );
    await s.database.clearAll();
    expect(await s.double.exists(LOCAL_DATABASE_NAME)).toBe(false);
    expect(s.storage.values.has(DATABASE_KEY_STORAGE_KEY)).toBe(false);
    expect(s.double.openConnections()).toBe(0);
    const fresh = await s.database.get();
    expect(await fresh.first('SELECT COUNT(*) AS total FROM outbox')).toEqual({ total: 0 });
  });

  it('erases the key even when the database was never opened or does not exist', async () => {
    const s = setup();
    await s.storage.setItem(DATABASE_KEY_STORAGE_KEY, 'a'.repeat(64));
    await s.database.clearAll();
    expect(s.storage.values.size).toBe(0);
  });

  it('erases even when the last opening had failed', async () => {
    const s = setup(createSqliteDouble({ cipher: false }));
    await expect(s.database.get()).rejects.toBeDefined();
    const pending = s.database.get().catch(() => undefined);
    await expect(s.database.clearAll()).resolves.toBeUndefined();
    await pending;
  });

  it('reports storage when the file cannot be removed', async () => {
    const double = createSqliteDouble();
    const s = setup(double, {
      ...double,
      remove: async () => {
        throw new Error('locked');
      },
    });
    await s.database.get();
    await expect(s.database.clearAll()).rejects.toMatchObject({ code: 'storage' });
  });
});
