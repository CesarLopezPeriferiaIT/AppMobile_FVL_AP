import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { createSqliteDaneCatalogStore } from '../../../../src/features/authentication/infrastructure/sqlite-dane-catalog-store';
import { createCachedDaneCatalog } from '../../../../src/features/authentication/infrastructure/cached-dane-catalog';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

it('downloads once, persists all municipalities in real SQLite and reloads without HTTP after a restart', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'ap-dane-cache-'));
  const handles: DatabaseSync[] = [];
  jest.mocked(openDatabaseAsync).mockImplementation(async () => {
    const db = new DatabaseSync(join(folder, 'reference.sqlite'));
    handles.push(db);
    return {
      execAsync: async (sql: string) => db.exec(sql),
      getFirstAsync: async (sql: string, ...parameters: string[]) =>
        db.prepare(sql).get(...parameters) ?? null,
      runAsync: async (sql: string, ...parameters: string[]) => db.prepare(sql).run(...parameters),
    } as unknown as SQLiteDatabase;
  });
  const municipalities = Array.from({ length: 1120 }, (_, index) => {
    const code = String(11000 + index);
    return { code, name: `Municipio ${index}`, departmentCode: code.slice(0, 2) };
  });
  const remote = {
    roles: jest.fn(async () => []),
    departments: jest.fn(async () => [
      { code: '11', name: 'Bogotá' },
      { code: '12', name: 'Departamento 12' },
    ]),
    municipalities: jest.fn(async () => municipalities),
  };
  try {
    const first = createCachedDaneCatalog(
      remote,
      createSqliteDaneCatalogStore('https://dev.test/backend/dev/v1'),
    );
    await Promise.all([first.departments(), first.municipalities()]);
    for (const handle of handles.splice(0)) handle.close();
    remote.departments.mockRejectedValue(new Error('offline'));
    remote.municipalities.mockRejectedValue(new Error('offline'));
    const restarted = createCachedDaneCatalog(
      remote,
      createSqliteDaneCatalogStore('https://dev.test/backend/dev/v1'),
    );
    for (let admission = 0; admission < 5; admission++)
      expect(await restarted.municipalities()).toEqual(municipalities);
    expect(remote.departments).toHaveBeenCalledTimes(1);
    expect(remote.municipalities).toHaveBeenCalledTimes(1);
    const differentOrigin = createCachedDaneCatalog(
      remote,
      createSqliteDaneCatalogStore('https://qas.test/backend/qas/v1'),
    );
    await expect(differentOrigin.departments()).rejects.toThrow('offline');
  } finally {
    for (const handle of handles) handle.close();
    rmSync(folder, { recursive: true });
    jest.restoreAllMocks();
  }
});
