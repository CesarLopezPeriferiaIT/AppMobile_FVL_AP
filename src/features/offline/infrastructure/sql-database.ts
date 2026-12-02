/**
 * Minimal SQL port used by the offline infrastructure, so the outbox store and
 * the migrations can be tested with an in-memory double instead of the
 * native module.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export type SqlValue = string | number | null;

export type SqlDatabase = {
  readonly exec: (sql: string) => Promise<void>;
  readonly run: (
    sql: string,
    params?: readonly SqlValue[],
  ) => Promise<{ readonly changes: number }>;
  readonly all: <T>(sql: string, params?: readonly SqlValue[]) => Promise<T[]>;
  readonly first: <T>(sql: string, params?: readonly SqlValue[]) => Promise<T | null>;
  // Si la tarea lanza, se revierte todo lo que hizo.
  readonly transaction: (task: () => Promise<void>) => Promise<void>;
  readonly close: () => Promise<void>;
};

export type SqlDriver = {
  readonly open: (name: string) => Promise<SqlDatabase>;
  readonly exists: (name: string) => Promise<boolean>;
  // Borra el archivo y sus auxiliares (-wal, -shm). La base debe estar cerrada.
  readonly remove: (name: string) => Promise<void>;
};
