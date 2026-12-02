/**
 * Tests for the expo-sqlite adapter of the SQL port (native module mocked).
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { expoSqliteDriver } from '../../../../src/features/offline/infrastructure/expo-sqlite-driver';

const mockDatabase = {
  execAsync: jest.fn(async () => undefined),
  runAsync: jest.fn(async () => ({ changes: 2, lastInsertRowId: 1 })),
  getAllAsync: jest.fn(async () => [{ a: 1 }]),
  getFirstAsync: jest.fn(async () => ({ a: 1 })),
  withTransactionAsync: jest.fn(async (task: () => Promise<void>) => task()),
  closeAsync: jest.fn(async () => undefined),
};
const mockFiles = { exists: false, path: [] as string[] };

jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: jest.fn(async () => mockDatabase),
  deleteDatabaseAsync: jest.fn(async () => undefined),
}));

jest.mock('expo-file-system', () => ({
  Paths: { document: 'documents' },
  File: jest.fn().mockImplementation((...parts: string[]) => {
    mockFiles.path = parts;
    return { exists: mockFiles.exists };
  }),
}));

const sqlite: { openDatabaseAsync: jest.Mock; deleteDatabaseAsync: jest.Mock } =
  jest.requireMock('expo-sqlite');

describe('expoSqliteDriver', () => {
  it('adapts every operation of the port', async () => {
    const database = await expoSqliteDriver.open('fvl.db');
    expect(sqlite.openDatabaseAsync).toHaveBeenCalledWith('fvl.db');
    await database.exec('PRAGMA x');
    expect(await database.run('UPDATE t SET a = ?', [1])).toEqual({ changes: 2 });
    expect(await database.run('DELETE FROM t')).toEqual({ changes: 2 });
    expect(await database.all('SELECT * FROM t WHERE a = ?', [1])).toEqual([{ a: 1 }]);
    expect(await database.all('SELECT * FROM t')).toEqual([{ a: 1 }]);
    expect(await database.first('SELECT * FROM t WHERE a = ?', [1])).toEqual({ a: 1 });
    expect(await database.first('SELECT * FROM t')).toEqual({ a: 1 });
    const task = jest.fn(async () => undefined);
    await database.transaction(task);
    await database.close();
    expect(mockDatabase.runAsync).toHaveBeenCalledWith('UPDATE t SET a = ?', [1]);
    expect(mockDatabase.getAllAsync).toHaveBeenCalledWith('SELECT * FROM t', []);
    expect(mockDatabase.withTransactionAsync).toHaveBeenCalledWith(task);
    expect(task).toHaveBeenCalled();
    expect(mockDatabase.closeAsync).toHaveBeenCalled();
  });

  it('looks for the file in Documents/SQLite and removes it with expo-sqlite', async () => {
    mockFiles.exists = true;
    expect(await expoSqliteDriver.exists('fvl.db')).toBe(true);
    expect(mockFiles.path).toEqual(['documents', 'SQLite', 'fvl.db']);
    await expoSqliteDriver.remove('fvl.db');
    expect(sqlite.deleteDatabaseAsync).toHaveBeenCalledWith('fvl.db');
  });
});
