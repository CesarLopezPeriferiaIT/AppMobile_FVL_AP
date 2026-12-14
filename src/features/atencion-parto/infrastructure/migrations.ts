/**
 * SQLite migrations of the visit database.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { Migration } from '../../offline/infrastructure/migrations';

// HU17–22 and offline builds both shipped a version 4. Keep the partogram
// schema compatible when an installation switches between the two branches.
const partogramSchema = [
  'CREATE TABLE IF NOT EXISTS ap_partogram (visit_id TEXT PRIMARY KEY REFERENCES ap_visit(id), id TEXT UNIQUE NOT NULL)',
  'CREATE TABLE IF NOT EXISTS ap_partogram_entry (visit_id TEXT NOT NULL REFERENCES ap_partogram(visit_id), id TEXT NOT NULL, revision INTEGER NOT NULL, captured_at_ms INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (visit_id, id, revision))',
  'CREATE INDEX IF NOT EXISTS ap_partogram_entry_order ON ap_partogram_entry(visit_id, captured_at_ms, id, revision)',
];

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
    statements: [
      'CREATE TABLE ap_scope_import (source_database TEXT PRIMARY KEY, imported_at TEXT NOT NULL)',
    ],
  },
  {
    version: 4,
    name: 'ap-partogram-and-entry-revisions',
    statements: partogramSchema,
  },
  {
    version: 5,
    name: 'ap-reconcile-partogram-and-offline-delivery',
    statements: [
      ...partogramSchema,
      'CREATE TABLE IF NOT EXISTS ap_operation_problem (op_id TEXT PRIMARY KEY REFERENCES ap_operation(op_id), kind TEXT NOT NULL)',
      'CREATE TABLE IF NOT EXISTS ap_module_copy (site_id TEXT PRIMARY KEY, body TEXT NOT NULL)',
    ],
  },
  {
    // HU-23 a HU-28: hechos clínicos con revisiones y protocolos de emergencia.
    // El índice parcial impide dos protocolos activos del mismo tipo en una visita.
    version: 6,
    name: 'ap-clinical-facts-and-protocols',
    statements: [
      'CREATE TABLE IF NOT EXISTS ap_clinical_fact (visit_id TEXT NOT NULL REFERENCES ap_visit(id), id TEXT NOT NULL, revision INTEGER NOT NULL, clinical_at_ms INTEGER NOT NULL, type TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (visit_id, id, revision))',
      'CREATE INDEX IF NOT EXISTS ap_clinical_fact_order ON ap_clinical_fact(visit_id, clinical_at_ms, id, revision)',
      'CREATE TABLE IF NOT EXISTS ap_protocol (visit_id TEXT NOT NULL REFERENCES ap_visit(id), id TEXT NOT NULL, type TEXT NOT NULL, started_at_ms INTEGER NOT NULL, ended_at_ms INTEGER, end_reason TEXT, body TEXT NOT NULL, PRIMARY KEY (visit_id, id))',
      'CREATE UNIQUE INDEX IF NOT EXISTS ap_protocol_one_active ON ap_protocol(visit_id, type) WHERE ended_at_ms IS NULL',
    ],
  },
];
