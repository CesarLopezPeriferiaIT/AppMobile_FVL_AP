/**
 * Tests for the versioned, idempotent migrations runner.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  runMigrations,
  type Migration,
} from '../../../../src/features/offline/infrastructure/migrations';
import { OFFLINE_MIGRATIONS } from '../../../../src/features/offline/infrastructure/offline-migrations';
import { createSqliteDouble } from '../../../support/sqlite-double';

const V1: Migration = { version: 1, name: 'one', statements: ['CREATE TABLE a (x INTEGER)'] };
const V2: Migration = {
  version: 2,
  name: 'two',
  statements: ['CREATE TABLE b (y TEXT)', 'CREATE INDEX b_y ON b (y)'],
};

const openDouble = async (options: Parameters<typeof createSqliteDouble>[0] = {}) => {
  const double = createSqliteDouble(options);
  const database = await double.open('test.db');
  const tables = async (): Promise<string[]> =>
    (
      await database.all<{ readonly name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
      )
    ).map((row) => row.name);
  const versions = async (): Promise<number[]> =>
    (
      await database.all<{ readonly version: number }>(
        'SELECT version FROM schema_migrations ORDER BY version',
      )
    ).map((row) => row.version);
  return { database, tables, versions };
};

describe('runMigrations', () => {
  it('applies pending versions in order and records each one', async () => {
    const s = await openDouble();
    expect(await runMigrations(s.database, [V1, V2], () => 7)).toEqual([1, 2]);
    expect(await s.tables()).toEqual(['a', 'b', 'schema_migrations']);
    expect(
      await s.database.all(
        'SELECT version, name, applied_at FROM schema_migrations ORDER BY version',
      ),
    ).toEqual([
      { version: 1, name: 'one', applied_at: 7 },
      { version: 2, name: 'two', applied_at: 7 },
    ]);
  });

  it('is idempotent: running again applies nothing', async () => {
    const s = await openDouble();
    await runMigrations(s.database, [V1, V2], () => 1);
    expect(await runMigrations(s.database, [V1, V2], () => 2)).toEqual([]);
    expect(await s.versions()).toEqual([1, 2]);
  });

  it('only applies the versions added after the last one', async () => {
    const s = await openDouble();
    await runMigrations(s.database, [V1], () => 1);
    expect(await runMigrations(s.database, [V1, V2], () => 2)).toEqual([2]);
  });

  it('rolls back a failing migration completely and keeps the previous ones', async () => {
    const s = await openDouble({ failOn: (sql) => sql === 'CREATE INDEX b_y ON b (y)' });
    await expect(runMigrations(s.database, [V1, V2], () => 1)).rejects.toThrow('forced failure');
    expect(await s.versions()).toEqual([1]);
    // La tabla b se creó dentro de la transacción de la versión 2 y se revirtió.
    expect(await s.tables()).toEqual(['a', 'schema_migrations']);
  });

  it.each([
    ['repeated versions', [V1, V1]],
    ['decreasing versions', [V2, V1]],
    ['a version below 1', [{ ...V1, version: 0 }]],
    ['a non-integer version', [{ ...V1, version: 1.5 }]],
  ] as const)('refuses %s without touching the schema', async (_label, list) => {
    const s = await openDouble();
    await expect(runMigrations(s.database, list, () => 1)).rejects.toMatchObject({
      code: 'storage',
    });
    expect(await s.tables()).toEqual([]);
  });

  it('creates the outbox with its ordering index', async () => {
    const s = await openDouble();
    await runMigrations(s.database, OFFLINE_MIGRATIONS, () => 1);
    const index = await s.database.all<{ readonly name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'outbox' AND name = 'outbox_status_seq'",
    );
    expect(index).toHaveLength(1);
    await expect(
      s.database.run(
        "INSERT INTO outbox (id, entity, operation, payload, idempotency_key, status, created_at, next_attempt_at) VALUES ('1', 'n', 'upsert', '{}', 'k', 'pending', 1, 1)",
      ),
    ).rejects.toThrow(/CHECK/);
  });
});
