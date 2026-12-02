/**
 * Double of the SQL port over node:sqlite (in memory), so migrations and the
 * outbox run real SQL in Jest. It emulates what matters of SQLCipher: the
 * `cipher_version` check, the key applied with PRAGMA key and the failure to
 * read with a different key. Files survive close/open until removed.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import type {
  SqlDatabase,
  SqlDriver,
  SqlValue,
} from '../../src/features/offline/infrastructure/sql-database';

type SimulatedFile = {
  readonly engine: DatabaseSync;
  key: string | null;
};

export type SqliteDoubleOptions = {
  // false simula un binario sin SQLCipher: PRAGMA cipher_version no devuelve filas.
  readonly cipher?: boolean;
  // Permite inyectar fallos por sentencia (p. ej. una migración rota).
  readonly failOn?: (sql: string) => boolean;
};

export type SqliteDouble = SqlDriver & {
  readonly statements: string[];
  readonly openConnections: () => number;
  readonly fileKey: (name: string) => string | null;
  // Simula un archivo cifrado con otra llave (llave perdida o archivo dañado).
  readonly corruptKey: (name: string) => void;
  readonly engineOf: (name: string) => DatabaseSync | undefined;
};

const KEY_PRAGMA = /^PRAGMA key = "x'([0-9a-f]+)'"$/;
const NOT_A_DATABASE = 'file is not a database';

const toInput = (params: readonly SqlValue[]): SQLInputValue[] => [...params];

export const createSqliteDouble = ({
  cipher = true,
  failOn = () => false,
}: SqliteDoubleOptions = {}): SqliteDouble => {
  const files = new Map<string, SimulatedFile>();
  const statements: string[] = [];
  let open = 0;

  const connect = (file: SimulatedFile): SqlDatabase => {
    let unlocked = file.key === null;
    let closed = false;

    const guard = (sql: string): void => {
      statements.push(sql);
      if (closed) {
        throw new Error('database is closed');
      }
      if (failOn(sql)) {
        throw new Error(`forced failure: ${sql}`);
      }
      const keyMatch = KEY_PRAGMA.exec(sql.trim());
      if (keyMatch) {
        const key = keyMatch[1] ?? null;
        // Una base nueva queda cifrada con la primera llave que recibe.
        file.key ??= key;
        unlocked = file.key === key;
        return;
      }
      if (!unlocked && !sql.startsWith('PRAGMA cipher_version')) {
        throw new Error(NOT_A_DATABASE);
      }
    };

    const isKeyPragma = (sql: string): boolean => KEY_PRAGMA.test(sql.trim());

    return {
      exec: async (sql) => {
        guard(sql);
        if (!isKeyPragma(sql)) {
          file.engine.exec(sql);
        }
      },
      run: async (sql, params = []) => {
        guard(sql);
        const result = file.engine.prepare(sql).run(...toInput(params));
        return { changes: Number(result.changes) };
      },
      all: async <T>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> => {
        guard(sql);
        return file.engine.prepare(sql).all(...toInput(params)) as T[];
      },
      first: async <T>(sql: string, params: readonly SqlValue[] = []): Promise<T | null> => {
        guard(sql);
        if (sql.startsWith('PRAGMA cipher_version')) {
          return cipher ? ({ cipher_version: '4.17.0 test' } as T) : null;
        }
        return (file.engine.prepare(sql).get(...toInput(params)) as T | undefined) ?? null;
      },
      transaction: async (task) => {
        guard('BEGIN');
        file.engine.exec('BEGIN');
        try {
          await task();
          file.engine.exec('COMMIT');
        } catch (error) {
          file.engine.exec('ROLLBACK');
          throw error;
        }
      },
      close: async () => {
        if (!closed) {
          closed = true;
          open -= 1;
        }
      },
    };
  };

  return {
    statements,
    openConnections: () => open,
    fileKey: (name) => files.get(name)?.key ?? null,
    corruptKey: (name) => {
      const file = files.get(name);
      if (file) {
        file.key = 'f'.repeat(64);
      }
    },
    engineOf: (name) => files.get(name)?.engine,
    open: async (name) => {
      const file = files.get(name) ?? { engine: new DatabaseSync(':memory:'), key: null };
      files.set(name, file);
      open += 1;
      return connect(file);
    },
    exists: async (name) => files.has(name),
    remove: async (name) => {
      if (!files.delete(name)) {
        throw new Error('Database not found');
      }
    },
  };
};
