import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

/**
 * Copia local de los paquetes de reglas publicados (datos institucionales, sin datos de pacientes).
 * Se guarda el paquete completo, con huella y firma, para volver a verificarlo al leerlo. Los paquetes
 * no se borran: las visitas abiertas siguen evaluándose con el paquete con que empezaron. La app trabaja
 * con la versión activa, que se actualiza solo después de un login exitoso con conexión.
 * La tabla se crea al vuelo para no ocupar un número de migración compartido entre ramas.
 */
export interface RulePackageStore {
  get(ruleSetId: string): Promise<unknown>;
  all(): Promise<unknown[]>;
  save(ruleSetId: string, validFrom: string, body: unknown): Promise<void>;
  /** Versión con la que trabaja la app: la última obtenida tras un login exitoso. */
  getActiveId(): Promise<string | null>;
  setActiveId(ruleSetId: string): Promise<void>;
}

const TABLES = [
  'CREATE TABLE IF NOT EXISTS ap_rule_set_package_v1 (rule_set_id TEXT PRIMARY KEY NOT NULL, valid_from TEXT NOT NULL, body TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS ap_rule_set_state_v1 (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)',
].join(';\n');

const parse = (body: string | undefined): unknown => {
  if (body === undefined) return null;
  try {
    return JSON.parse(body) as unknown;
  } catch {
    return null;
  }
};

export function createSqliteRulePackageStore(
  databaseName = 'fvl-ap-rule-packages.db',
  open: (name: string) => Promise<SQLiteDatabase> = openDatabaseAsync,
): RulePackageStore {
  let database: Promise<SQLiteDatabase> | null = null;
  const db = () => {
    database ??= (async () => {
      const opened = await open(databaseName);
      await opened.execAsync(TABLES);
      return opened;
    })().catch((error: unknown) => {
      database = null;
      throw error;
    });
    return database;
  };
  return {
    async get(ruleSetId) {
      const row = await (
        await db()
      ).getFirstAsync<{ body: string }>(
        'SELECT body FROM ap_rule_set_package_v1 WHERE rule_set_id = ?',
        ruleSetId,
      );
      return parse(row?.body);
    },
    async all() {
      const rows = await (
        await db()
      ).getAllAsync<{ body: string }>(
        'SELECT body FROM ap_rule_set_package_v1 ORDER BY valid_from DESC',
      );
      return rows.map((row) => parse(row.body)).filter((value) => value !== null);
    },
    async getActiveId() {
      const row = await (
        await db()
      ).getFirstAsync<{ value: string }>(
        "SELECT value FROM ap_rule_set_state_v1 WHERE key = 'active'",
      );
      return row?.value ?? null;
    },
    async setActiveId(ruleSetId) {
      await (
        await db()
      ).runAsync(
        "INSERT OR REPLACE INTO ap_rule_set_state_v1 (key, value) VALUES ('active', ?)",
        ruleSetId,
      );
    },
    async save(ruleSetId, validFrom, body) {
      await (
        await db()
      ).runAsync(
        'INSERT OR REPLACE INTO ap_rule_set_package_v1 (rule_set_id, valid_from, body) VALUES (?, ?, ?)',
        ruleSetId,
        validFrom,
        JSON.stringify(body),
      );
    },
  };
}
