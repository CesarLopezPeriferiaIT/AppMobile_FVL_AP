/**
 * Registry of the local database schema. Features append their own versions at
 * the end; existing versions are never edited once released.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { Migration } from './migrations';

export const OFFLINE_MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'create-outbox',
    statements: [
      // `seq` da el orden de llegada: el reloj del teléfono puede cambiar y desordenaría los envíos.
      `CREATE TABLE outbox (
        seq INTEGER PRIMARY KEY,
        id TEXT NOT NULL UNIQUE,
        entity TEXT NOT NULL,
        operation TEXT NOT NULL CHECK (operation IN ('create', 'update', 'delete')),
        payload TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL CHECK (status IN ('pending', 'sending', 'failed')),
        attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        created_at INTEGER NOT NULL,
        next_attempt_at INTEGER NOT NULL
      )`,
      // Sirve a la lectura del lote (status = 'pending' ORDER BY seq) y a los conteos por estado.
      'CREATE INDEX outbox_status_seq ON outbox (status, seq)',
    ],
  },
];
