/**
 * SQLite store for the cached DANE catalog.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import type { DaneCatalog, DaneCatalogStore } from './cached-dane-catalog';

// Reference data only: no credentials, patient records or clinical rules are stored here.
// The origin scopes each snapshot so local/dev/qas/prd never share downloaded catalogs.
export function createSqliteDaneCatalogStore(origin: string): DaneCatalogStore {
  let database: Promise<SQLiteDatabase> | null = null;
  function open(): Promise<SQLiteDatabase> {
    database ??= (async () => {
      const db = await openDatabaseAsync('fvl-reference-catalogs.db');
      await db.execAsync(
        'CREATE TABLE IF NOT EXISTS dane_catalog_v1 (origin TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL)',
      );
      return db;
    })().catch((error: unknown) => {
      database = null;
      throw error;
    });
    return database;
  }
  return {
    load: async () => {
      const db = await open();
      const row = await db.getFirstAsync<{ body: string }>(
        'SELECT body FROM dane_catalog_v1 WHERE origin = ?',
        origin,
      );
      if (!row) return null;
      try {
        const parsed = JSON.parse(row.body) as DaneCatalog;
        if (
          !Array.isArray(parsed.departments) ||
          !parsed.departments.length ||
          !Array.isArray(parsed.municipalities) ||
          !parsed.municipalities.length ||
          !parsed.departments.every(
            (item) => /^\d{2}$/.test(item.code) && typeof item.name === 'string',
          ) ||
          !parsed.municipalities.every(
            (item) =>
              /^\d{5}$/.test(item.code) &&
              typeof item.name === 'string' &&
              /^\d{2}$/.test(item.departmentCode) &&
              item.code.startsWith(item.departmentCode),
          )
        )
          return null;
        return parsed;
      } catch {
        return null;
      }
    },
    save: async (catalog) => {
      const db = await open();
      await db.runAsync(
        'INSERT OR REPLACE INTO dane_catalog_v1 (origin, body) VALUES (?, ?)',
        origin,
        JSON.stringify(catalog),
      );
    },
  };
}
