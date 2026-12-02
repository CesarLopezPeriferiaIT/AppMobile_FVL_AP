/**
 * Versioned, idempotent schema migrations. Each migration runs in its own
 * transaction together with its row in `schema_migrations`, so a failure
 * leaves no half-applied version and is retried on the next opening.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createAppError } from '../../../core/errors/app-error';
import type { SqlDatabase } from './sql-database';

export type Migration = {
  readonly version: number;
  readonly name: string;
  readonly statements: readonly string[];
};

const CREATE_VERSION_TABLE = `CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at INTEGER NOT NULL
)`;

const isStrictlyIncreasing = (migrations: readonly Migration[]): boolean =>
  migrations.every(
    (migration, index) =>
      Number.isInteger(migration.version) &&
      migration.version > 0 &&
      (index === 0 || migration.version > (migrations[index - 1]?.version ?? 0)),
  );

const applyMigration = async (
  database: SqlDatabase,
  migration: Migration,
  appliedAt: number,
): Promise<void> =>
  database.transaction(async () => {
    for (const statement of migration.statements) {
      await database.exec(statement);
    }
    await database.run(
      'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      [migration.version, migration.name, appliedAt],
    );
  });

// Devuelve las versiones aplicadas en esta llamada (vacío si el esquema ya estaba al día).
export const runMigrations = async (
  database: SqlDatabase,
  migrations: readonly Migration[],
  now: () => number,
): Promise<readonly number[]> => {
  // Una lista desordenada es un error de programación: mejor fallar que dejar el esquema a medias.
  if (!isStrictlyIncreasing(migrations)) {
    throw createAppError('storage', 'Migrations must have strictly increasing versions');
  }
  await database.exec(CREATE_VERSION_TABLE);
  const row = await database.first<{ readonly version: number | null }>(
    'SELECT MAX(version) AS version FROM schema_migrations',
  );
  const current = row?.version ?? 0;
  const pending = migrations.filter((migration) => migration.version > current);
  for (const migration of pending) {
    await applyMigration(database, migration, now());
  }
  return pending.map((migration) => migration.version);
};
