/**
 * Encrypted SQLite repository of visits, facts, protocols and the sync queue.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { ClinicalFact } from '../domain/clinical-fact';
import type { PartogramEntry } from '../domain/partogram';
import type { Protocol } from '../domain/protocol';
import { createSerialQueue, type SerialQueue } from '../../../core/storage/serial-queue';
import type { SqlDatabase } from '../../offline/infrastructure/sql-database';
import type { VisitRepository } from '../application/ports';
import type { Visit } from '../domain/visit';
import type {
  VisitBlock,
  VisitOperation,
  VisitReceipt,
  VisitDelivery,
} from '../domain/sync-contract';

/**
 * Imports a former site-scoped database into the account partition without
 * removing the source. The import marker and rows commit together, so an app
 * restart cannot leave a half-imported queue.
 */
export async function importLegacyVisitPartition(
  source: SqlDatabase,
  destination: SqlDatabase,
  sourceName: string,
  importedAt: string,
): Promise<void> {
  const existing = await destination.first<{ source_database: string }>(
    'SELECT source_database FROM ap_scope_import WHERE source_database = ?',
    [sourceName],
  );
  if (existing) return;

  const visits = await source.all<{
    id: string;
    revision: number;
    updated_at: string;
    closed: number;
    body: string;
  }>('SELECT id, revision, updated_at, closed, body FROM ap_visit ORDER BY updated_at, id');
  const operations = await source.all<{
    op_id: string;
    visit_id: string;
    body: string;
    sent: number;
    receipt: string | null;
    protected_request: string | null;
  }>(
    'SELECT op_id, visit_id, body, sent, receipt, protected_request FROM ap_operation ORDER BY sequence',
  );
  await destination.transaction(async () => {
    for (const visit of visits) {
      await destination.run(
        'INSERT OR IGNORE INTO ap_visit(id, revision, updated_at, closed, body) VALUES(?, ?, ?, ?, ?)',
        [visit.id, visit.revision, visit.updated_at, visit.closed, visit.body],
      );
    }
    for (const operation of operations) {
      await destination.run(
        'INSERT OR IGNORE INTO ap_operation(op_id, visit_id, body, sent, receipt, protected_request) VALUES(?, ?, ?, ?, ?, ?)',
        [
          operation.op_id,
          operation.visit_id,
          operation.body,
          operation.sent,
          operation.receipt,
          operation.protected_request,
        ],
      );
    }
    await destination.run(
      'INSERT INTO ap_scope_import(source_database, imported_at) VALUES(?, ?)',
      [sourceName, importedAt],
    );
  });
}

const PARAMETER_COPY_PREFIX = 'parametros:';

const BLOCKED_VISITS = `SELECT o.visit_id FROM ap_operation o JOIN ap_operation_problem p ON p.op_id = o.op_id
  WHERE o.receipt IS NULL AND p.kind IN ('conflict', 'rejected')`;

/** `serial` se comparte entre los repositorios de una misma base: expo-sqlite les da la misma conexión. */
export function createVisitRepository(
  database: SqlDatabase,
  requiresSnapshot = false,
  serial: SerialQueue = createSerialQueue(),
): VisitRepository & {
  delivery(): Promise<VisitDelivery[]>;
  recordDeliveryProblem(opId: string, kind: 'failed' | VisitBlock): Promise<void>;
  retryRejected(): Promise<void>;
  readModuleBundle(siteId: string): Promise<string | null>;
  replaceModuleBundle(siteId: string, body: string): Promise<void>;
  readParameterCopy(siteId: string): Promise<string | null>;
  replaceParameterCopy(siteId: string, body: string): Promise<void>;
  prepareRequest(opId: string, protect: () => Promise<string>): Promise<string>;
} {
  // All reads and writes share the same queue to prevent interleaving transactions.
  const read = async (id: string): Promise<Visit | null> => {
    const row = await database.first<{ body: string }>('SELECT body FROM ap_visit WHERE id = ?', [
      id,
    ]);
    return row ? (JSON.parse(row.body) as Visit) : null;
  };
  const loadPartogram = async (visit: Visit | null): Promise<Visit | null> => {
    if (!visit || !visit.partogram?.id) return visit;
    const rows = await database.all<{ body: string }>(
      'SELECT body FROM ap_partogram_entry WHERE visit_id = ? ORDER BY captured_at_ms, id, revision',
      [visit.id],
    );
    return {
      ...visit,
      partogram: {
        id: visit.partogram.id,
        entries: rows.map((row) => JSON.parse(row.body) as PartogramEntry),
      },
    };
  };
  // Una partición sin la migración 6 (por ejemplo, una base heredada) no tiene estas tablas.
  let clinicalTables: Promise<boolean> | null = null;
  const hasClinicalTables = () =>
    (clinicalTables ??= database
      .first<{ n: number }>(
        "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('ap_clinical_fact', 'ap_protocol')",
      )
      .then((row) => Number(row?.n) === 2));
  // Hechos y protocolos viven en sus tablas; el cuerpo de la visita no los repite.
  const loadClinical = async (visit: Visit | null): Promise<Visit | null> => {
    if (!visit || !(await hasClinicalTables())) return visit;
    const facts = await database.all<{ body: string }>(
      'SELECT body FROM ap_clinical_fact WHERE visit_id = ? ORDER BY clinical_at_ms, id, revision',
      [visit.id],
    );
    const protocols = await database.all<{ body: string }>(
      'SELECT body FROM ap_protocol WHERE visit_id = ? ORDER BY started_at_ms, id',
      [visit.id],
    );
    if (!facts.length && !protocols.length) return visit;
    return {
      ...visit,
      clinicalFacts: facts.map((row) => JSON.parse(row.body) as ClinicalFact),
      protocols: protocols.map((row) => JSON.parse(row.body) as Protocol),
    };
  };
  const writeClinical = async (visit: Visit) => {
    if (!visit.clinicalFacts?.length && !visit.protocols?.length) return;
    if (!(await hasClinicalTables())) throw new Error('AP_SCHEMA_OUTDATED');
    if (visit.clinicalFacts?.length) {
      const stored = new Set(
        (
          await database.all<{ id: string; revision: number }>(
            'SELECT id, revision FROM ap_clinical_fact WHERE visit_id = ?',
            [visit.id],
          )
        ).map((row) => `${row.id}:${row.revision}`),
      );
      // Las revisiones guardadas son inmutables; solo se agregan las nuevas.
      for (const fact of visit.clinicalFacts) {
        if (stored.has(`${fact.id}:${fact.revision}`)) continue;
        await database.run(
          'INSERT INTO ap_clinical_fact(visit_id, id, revision, clinical_at_ms, type, body) VALUES(?, ?, ?, ?, ?, ?)',
          [
            visit.id,
            fact.id,
            fact.revision,
            Date.parse(fact.clinicalAt),
            fact.type,
            JSON.stringify(fact),
          ],
        );
      }
    }
    for (const protocol of visit.protocols ?? []) {
      await database.run(
        'INSERT INTO ap_protocol(visit_id, id, type, started_at_ms, ended_at_ms, end_reason, body) VALUES(?, ?, ?, ?, ?, ?, ?) ON CONFLICT(visit_id, id) DO UPDATE SET ended_at_ms=excluded.ended_at_ms, end_reason=excluded.end_reason, body=excluded.body WHERE ap_protocol.ended_at_ms IS NULL',
        [
          visit.id,
          protocol.id,
          protocol.type,
          Date.parse(protocol.startedAt),
          protocol.endedAt === null ? null : Date.parse(protocol.endedAt),
          protocol.endReason,
          JSON.stringify(protocol),
        ],
      );
    }
  };
  return {
    list: () =>
      serial(async () => {
        const visits = (
          await database.all<{ body: string }>(
            'SELECT body FROM ap_visit WHERE closed = 0 ORDER BY updated_at DESC LIMIT 200',
          )
        ).map((row) => JSON.parse(row.body) as Visit);
        // P-00 muestra el banner de protocolos activos sin cargar la visita completa.
        if (!(await hasClinicalTables())) return visits;
        const active = await database.all<{ visit_id: string; body: string }>(
          'SELECT visit_id, body FROM ap_protocol WHERE ended_at_ms IS NULL',
        );
        if (!active.length) return visits;
        return visits.map((visit) => {
          const protocols = active
            .filter((row) => row.visit_id === visit.id)
            .map((row) => JSON.parse(row.body) as Protocol);
          return protocols.length ? { ...visit, protocols } : visit;
        });
      }),
    get: (id) => serial(async () => loadClinical(await loadPartogram(await read(id)))),
    save: (visit, operation, expectedRevision) =>
      serial(() =>
        database.transaction(async () => {
          const previous = await read(visit.id);
          if ((previous?.revision ?? 0) !== expectedRevision) throw new Error('VISIT_CHANGED');
          const snapshot = {
            ...visit,
            serverVersion: previous?.serverVersion ?? visit.serverVersion,
          };
          const { clinicalFacts: _facts, protocols: _protocols, ...withoutClinical } = snapshot;
          const stored = {
            ...withoutClinical,
            ...(visit.partogram ? { partogram: { id: visit.partogram.id, entries: [] } } : {}),
          };
          await database.run(
            'INSERT INTO ap_visit(id, revision, updated_at, closed, body) VALUES(?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision, updated_at=excluded.updated_at, closed=excluded.closed, body=excluded.body',
            [
              visit.id,
              visit.revision,
              visit.updatedAt,
              Number(visit.closed),
              JSON.stringify(stored),
            ],
          );
          if (visit.partogram) {
            if (previous?.partogram && previous.partogram.id !== visit.partogram.id)
              throw new Error('PARTOGRAM_CHANGED');
            if (!previous?.partogram) {
              await database.run('INSERT INTO ap_partogram(visit_id, id) VALUES(?, ?)', [
                visit.id,
                visit.partogram.id,
              ]);
            }
            // Each command adds at most one revision; existing rows remain immutable.
            if (
              ['AP_PARTOGRAM_OPENED', 'AP_TAKE_RECORDED', 'AP_TAKE_RECTIFIED'].includes(
                operation.payload.eventType ?? '',
              )
            ) {
              const entry = visit.partogram.entries.at(-1);
              if (!entry) throw new Error('PARTOGRAM_ENTRY_MISSING');
              await database.run(
                'INSERT INTO ap_partogram_entry(visit_id, id, revision, captured_at_ms, body) VALUES(?, ?, ?, ?, ?)',
                [
                  visit.id,
                  entry.id,
                  entry.revision,
                  Date.parse(entry.capturedAt),
                  JSON.stringify(entry),
                ],
              );
            }
          }
          await writeClinical(visit);
          await database.run('INSERT INTO ap_operation(op_id, visit_id, body) VALUES(?, ?, ?)', [
            operation.opId,
            visit.id,
            JSON.stringify({ ...operation, snapshot }),
          ]);
        }),
      ),
    delivery: () =>
      serial(async () => {
        const rows = await database.all<{
          visit_id: string;
          closed: number;
          updated_at: string;
          remaining: number;
          has_conflict: number;
          has_rejected: number;
          has_failed: number;
        }>(
          `SELECT o.visit_id, v.closed, v.updated_at, SUM(CASE WHEN o.receipt IS NULL THEN 1 ELSE 0 END) remaining,
          MAX(CASE WHEN o.receipt IS NULL AND p.kind = 'conflict' THEN 1 ELSE 0 END) has_conflict,
          MAX(CASE WHEN o.receipt IS NULL AND p.kind = 'rejected' THEN 1 ELSE 0 END) has_rejected,
          MAX(CASE WHEN o.receipt IS NULL AND p.kind = 'failed' THEN 1 ELSE 0 END) has_failed
          FROM ap_operation o JOIN ap_visit v ON v.id = o.visit_id
          LEFT JOIN ap_operation_problem p ON p.op_id = o.op_id
          GROUP BY o.visit_id, v.closed, v.updated_at ORDER BY MAX(o.sequence) DESC`,
        );
        return rows.map((row) => ({
          visitId: row.visit_id,
          closed: row.closed === 1,
          updatedAt: row.updated_at,
          remaining: row.remaining,
          state: row.has_conflict
            ? 'conflict'
            : row.has_rejected
              ? 'rejected'
              : row.has_failed
                ? 'failed'
                : row.remaining
                  ? 'pending'
                  : 'sent',
        }));
      }),
    recordDeliveryProblem: (opId, kind) =>
      serial(async () => {
        await database.run(
          `INSERT INTO ap_operation_problem(op_id, kind)
         SELECT op_id, ? FROM ap_operation WHERE op_id = ? AND receipt IS NULL
         ON CONFLICT(op_id) DO UPDATE SET kind = excluded.kind WHERE ap_operation_problem.kind <> 'conflict'`,
          [kind, opId],
        );
      }),
    // El servidor puede haberse corregido: a pedido del profesional, lo rechazado vuelve a la cola.
    retryRejected: () =>
      serial(async () => {
        await database.run(
          "UPDATE ap_operation_problem SET kind = 'failed' WHERE kind = 'rejected'",
        );
      }),
    readModuleBundle: (siteId) =>
      serial(
        async () =>
          (
            await database.first<{ body: string }>(
              'SELECT body FROM ap_module_copy WHERE site_id = ?',
              [siteId],
            )
          )?.body ?? null,
      ),
    replaceModuleBundle: (siteId, body) =>
      serial(async () => {
        await database.run(
          'INSERT INTO ap_module_copy(site_id, body) VALUES(?, ?) ON CONFLICT(site_id) DO UPDATE SET body = excluded.body',
          [siteId, body],
        );
      }),
    // HU-34: la última sección `parametros` válida comparte la copia de recursos de la sede
    // (sin tablas nuevas) con una clave propia que la descarga de módulos no toca.
    readParameterCopy: (siteId) =>
      serial(
        async () =>
          (
            await database.first<{ body: string }>(
              'SELECT body FROM ap_module_copy WHERE site_id = ?',
              [PARAMETER_COPY_PREFIX + siteId],
            )
          )?.body ?? null,
      ),
    replaceParameterCopy: (siteId, body) =>
      serial(async () => {
        await database.run(
          'INSERT INTO ap_module_copy(site_id, body) VALUES(?, ?) ON CONFLICT(site_id) DO UPDATE SET body = excluded.body',
          [PARAMETER_COPY_PREFIX + siteId, body],
        );
      }),
    nextOperation: () =>
      serial(async () => {
        let operation: VisitOperation | null = null;
        await database.transaction(async () => {
          // A legacy event cannot use the current visit as its historical snapshot.
          // Keep the whole affected visit pending without blocking independent visits.
          // Una visita en conflicto o rechazada espera revisión completa, en orden, sin frenar a las demás.
          const row = await database.first<{ body: string; sent: number }>(
            requiresSnapshot
              ? `SELECT body, sent FROM ap_operation WHERE receipt IS NULL
                 AND visit_id NOT IN (
                   SELECT visit_id FROM ap_operation WHERE receipt IS NULL
                   AND protected_request IS NULL AND json_extract(body, '$.snapshot') IS NULL
                 ) AND visit_id NOT IN (${BLOCKED_VISITS}) ORDER BY sequence LIMIT 1`
              : `SELECT body, sent FROM ap_operation WHERE receipt IS NULL
                 AND visit_id NOT IN (${BLOCKED_VISITS}) ORDER BY sequence LIMIT 1`,
          );
          if (!row) return;
          const pending = JSON.parse(row.body) as VisitOperation;
          const visit = await read(pending.visitId);
          if (!visit) throw new Error('VISIT_MISSING');
          operation = row.sent ? pending : { ...pending, baseVersion: visit.serverVersion };
          await database.run('UPDATE ap_operation SET body = ?, sent = 1 WHERE op_id = ?', [
            JSON.stringify(operation),
            pending.opId,
          ]);
        });
        return operation;
      }),
    prepareRequest: (opId, protect) =>
      serial(async () => {
        const readPending = () =>
          database.first<{ protected_request: string | null }>(
            'SELECT protected_request FROM ap_operation WHERE op_id = ? AND sent = 1 AND receipt IS NULL',
            [opId],
          );
        const pending = await readPending();
        if (!pending) throw new Error('AP_OPERATION_NOT_PENDING');
        if (pending.protected_request !== null) return pending.protected_request;

        const body = await protect();
        if (!body.trim()) throw new Error('AP_INVALID_PROTECTED_REQUEST');
        const result = await database.run(
          'UPDATE ap_operation SET protected_request = ? WHERE op_id = ? AND protected_request IS NULL AND sent = 1 AND receipt IS NULL',
          [body, opId],
        );
        if (result.changes === 1) return body;
        // Si otra conexión preparó la misma operación, prevalece el cuerpo ya guardado.
        const stored = (await readPending())?.protected_request;
        if (stored == null) throw new Error('AP_OPERATION_NOT_PENDING');
        return stored;
      }),
    applyReceipt: (receipt: VisitReceipt) =>
      serial(() =>
        database.transaction(async () => {
          const row = await database.first<{
            visit_id: string;
            sent: number;
            receipt: string | null;
            body: string;
          }>('SELECT visit_id, sent, receipt, body FROM ap_operation WHERE op_id = ?', [
            receipt.opId,
          ]);
          if (
            !row ||
            row.visit_id !== receipt.visitId ||
            !row.sent ||
            receipt.state !== 'APLICADA' ||
            !receipt.resultVersion
          )
            throw new Error('INVALID_RECEIPT');
          if (row.receipt) {
            if (row.receipt !== JSON.stringify(receipt)) throw new Error('RECEIPT_CHANGED');
            return;
          }
          const visit = await read(receipt.visitId);
          if (!visit) throw new Error('VISIT_MISSING');
          // HU-32 (D-05): el acuse de la operación de cierre confirma el cierre de la visita.
          const closing =
            visit.closeConfirmation === 'pending' &&
            (JSON.parse(row.body) as VisitOperation).payload.eventType === 'VISIT_CLOSED';
          const { closeConfirmation: _pending, ...confirmed } = visit;
          const updated: Visit = closing
            ? {
                ...confirmed,
                closed: true,
                serverVersion: receipt.resultVersion,
                fields: {
                  ...visit.fields,
                  fecha_cierre_confirmado: receipt.acknowledgedAt ?? null,
                },
              }
            : { ...visit, serverVersion: receipt.resultVersion };
          await database.run('UPDATE ap_visit SET body = ?, closed = ? WHERE id = ?', [
            JSON.stringify(updated),
            Number(updated.closed),
            visit.id,
          ]);
          await database.run('UPDATE ap_operation SET receipt = ? WHERE op_id = ?', [
            JSON.stringify(receipt),
            receipt.opId,
          ]);
        }),
      ),
    close: () => serial(() => database.close()),
  };
}
