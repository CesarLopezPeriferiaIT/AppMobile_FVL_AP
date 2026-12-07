import type { Migration } from '../../offline/infrastructure/migrations';

export const visitMigrations: readonly Migration[] = [
  {
    version: 1,
    name: 'ap-visits-and-durable-operations',
    statements: [
      `CREATE TABLE ap_visit (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, updated_at TEXT NOT NULL, closed INTEGER NOT NULL, body TEXT NOT NULL)`,
      `CREATE INDEX ap_visit_active ON ap_visit(closed, updated_at)`,
      `CREATE TABLE ap_operation (sequence INTEGER PRIMARY KEY AUTOINCREMENT, op_id TEXT UNIQUE NOT NULL, visit_id TEXT NOT NULL REFERENCES ap_visit(id), body TEXT NOT NULL, sent INTEGER NOT NULL DEFAULT 0, receipt TEXT)`,
      `CREATE INDEX ap_operation_pending ON ap_operation(receipt, sequence)`,
    ],
  },
  {
    version: 2,
    name: 'ap-persist-protected-request',
    statements: ['ALTER TABLE ap_operation ADD COLUMN protected_request TEXT'],
  },
  {
    version: 3,
    name: 'ap-account-owned-partition-imports',
    statements: ['CREATE TABLE ap_scope_import (source_database TEXT PRIMARY KEY, imported_at TEXT NOT NULL)'],
  },
];
