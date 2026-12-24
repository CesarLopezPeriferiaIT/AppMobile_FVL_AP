import { createSerialQueue } from '../../../../src/core/storage/serial-queue';
import { prepareOfflineModules } from '../../../../src/features/atencion-parto/application/sync-offline-modules';
import { usableModuleBundle } from '../../../../src/features/atencion-parto/domain/offline-module';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { create } from 'axios';
import { runMigrations } from '../../../../src/features/offline/infrastructure/migrations';
import type {
  SqlDatabase,
  SqlValue,
} from '../../../../src/features/offline/infrastructure/sql-database';
import { visitMigrations } from '../../../../src/features/atencion-parto/infrastructure/migrations';
import {
  createVisitRepository,
  importLegacyVisitPartition,
} from '../../../../src/features/atencion-parto/infrastructure/sqlite-visit-repository';
import type { Visit } from '../../../../src/features/atencion-parto/domain/visit';
import { saveVisitStep } from '../../../../src/features/atencion-parto/application/save-visit-step';
import { createVisitSync } from '../../../../src/features/atencion-parto/application/sync-visits';
import { listActiveVisits } from '../../../../src/features/atencion-parto/application/list-active-visits';
import { resumeVisit } from '../../../../src/features/atencion-parto/application/resume-visit';
import { createProtectedVisitSync } from '../../../../src/features/atencion-parto/infrastructure/ap-sync-transport';

const visit: Visit = {
  id: 'visit',
  episodeId: 'episode',
  subject: 'user',
  siteId: 'site',
  ruleSetId: 'rules',
  openedAt: '2026-12-03T12:00:00Z',
  updatedAt: '2026-12-03T12:00:00Z',
  screen: 'P-01',
  revision: 0,
  fields: {},
  eligible: null,
  completed: false,
  closed: false,
  serverVersion: null,
};
const evaluation = {
  errors: [],
  alerts: [],
  eligible: true,
  nextScreen: 'P-02' as const,
  complete: false,
};

const setup = (path = ':memory:', initialize = true) => {
  const sqlite = new DatabaseSync(path);
  sqlite.exec('PRAGMA foreign_keys=ON');
  if (initialize) {
    // La versión 5 crea las tablas de envío que la app siempre tiene al abrir la base.
    for (const index of [0, 4])
      for (const sql of visitMigrations[index]!.statements) sqlite.exec(sql);
  }
  const run = jest.fn(async (sql: string, params: readonly SqlValue[] = []) => ({
    changes: Number(sqlite.prepare(sql).run(...params).changes),
  }));
  const database: SqlDatabase = {
    exec: async (sql) => {
      sqlite.exec(sql);
    },
    run,
    all: async <T>(sql: string, params: readonly SqlValue[] = []) =>
      sqlite.prepare(sql).all(...params) as T[],
    first: async <T>(sql: string, params: readonly SqlValue[] = []) =>
      (sqlite.prepare(sql).get(...params) as T | undefined) ?? null,
    transaction: async (work) => {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        await work();
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
    close: async () => {
      sqlite.close();
    },
  };
  return { database, run, repository: createVisitRepository(database) };
};

it('serializes transactions issued by concurrent screens of the same SQLite partition', async () => {
  const { database, repository } = setup();
  const queue = createSerialQueue();
  const first = createVisitRepository({ ...database }, false, queue);
  const second = createVisitRepository({ ...database }, false, queue);
  try {
    const evaluator = { ruleSetId: 'rules', evaluate: () => evaluation };
    await Promise.all([
      saveVisitStep(
        first,
        evaluator,
        { ...visit, id: 'first' },
        {},
        () => 'op-1',
        () => visit.openedAt,
      ),
      saveVisitStep(
        second,
        evaluator,
        { ...visit, id: 'second' },
        {},
        () => 'op-2',
        () => visit.openedAt,
      ),
    ]);
    expect((await repository.list()).map(({ id }) => id).sort()).toEqual(['first', 'second']);
  } finally {
    await repository.close();
  }
});

it.each(['partogram', 'offline'])(
  'upgrades a %s v4 installation without losing pending visits',
  async (variant) => {
    const { database, repository } = setup(':memory:', false);
    try {
      const previous =
        variant === 'partogram'
          ? visitMigrations[3]!
          : {
              version: 4,
              name: 'ap-offline-delivery-status-and-module-cache',
              statements: [
                'CREATE TABLE ap_operation_problem (op_id TEXT PRIMARY KEY REFERENCES ap_operation(op_id), kind TEXT NOT NULL)',
                'CREATE TABLE ap_module_copy (site_id TEXT PRIMARY KEY, body TEXT NOT NULL)',
              ],
            };
      await runMigrations(database, [...visitMigrations.slice(0, 3), previous], Date.now);
      await saveVisitStep(
        repository,
        { ruleSetId: 'rules', evaluate: () => evaluation },
        visit,
        { eg_semanas: 38 },
        () => 'op',
        () => visit.openedAt,
      );
      if (variant === 'partogram') {
        await database.exec("INSERT INTO ap_partogram VALUES ('visit','p')");
        await expect(repository.delivery()).rejects.toThrow('no such table: ap_operation_problem');
      } else {
        await repository.recordDeliveryProblem('op', 'failed');
        await repository.replaceModuleBundle('site', 'cached');
      }
      expect(await runMigrations(database, visitMigrations, Date.now)).toEqual([5, 6]);
      expect(await runMigrations(database, visitMigrations, Date.now)).toEqual([]);
      expect(await repository.delivery()).toMatchObject([
        { visitId: 'visit', remaining: 1, state: variant === 'partogram' ? 'pending' : 'failed' },
      ]);
      expect(await repository.readModuleBundle('site')).toBe(
        variant === 'partogram' ? null : 'cached',
      );
      expect(await database.all('SELECT id FROM ap_partogram')).toEqual(
        variant === 'partogram' ? [{ id: 'p' }] : [],
      );
      expect(await repository.nextOperation()).toMatchObject({ opId: 'op', visitId: 'visit' });
    } finally {
      await repository.close();
    }
  },
);

it('recovers capture and original operation from the database after reopening the repository', async () => {
  const { repository, database } = setup();
  await saveVisitStep(
    repository,
    { ruleSetId: 'rules', evaluate: () => evaluation },
    visit,
    { eg_semanas: 38 },
    () => 'op',
    () => '2026-12-03T13:00:00Z',
  );
  const reopened = createVisitRepository(database);
  expect((await resumeVisit(reopened, 'visit')).screen).toBe('P-02');
  expect(await listActiveVisits(reopened)).toHaveLength(1);
  expect(await reopened.nextOperation()).toMatchObject({ opId: 'op', baseVersion: null });
  expect(await reopened.nextOperation()).toMatchObject({ opId: 'op', baseVersion: null });
  await reopened.close();
});

it('sends the motor conduct and coded alerts with the step for the mat_* projection', async () => {
  const { repository } = setup();
  await saveVisitStep(
    repository,
    {
      ruleSetId: 'rules',
      evaluate: () => ({
        ...evaluation,
        guidance: ['Continuar en nivel I según Variables clínicas.'],
        alertRecords: [{ code: 'MSG-12', level: 'informativa' }],
      }),
    },
    visit,
    { eg_semanas: 38 },
    () => 'op-alerts',
    () => '2026-12-03T13:00:00Z',
  );
  expect((await repository.nextOperation())?.payload).toMatchObject({
    guidance: ['Continuar en nivel I según Variables clínicas.'],
    alerts: [{ code: 'MSG-12', level: 'informativa' }],
  });
  await repository.close();
});

it('sends empty conduct and alert lists when the motor gives none', async () => {
  const { repository } = setup();
  await saveVisitStep(
    repository,
    {
      ruleSetId: 'rules',
      evaluate: () => ({ ...evaluation, guidance: undefined, alertRecords: undefined }),
    },
    visit,
    { eg_semanas: 38 },
    () => 'op-empty',
    () => '2026-12-03T13:00:00Z',
  );
  expect((await repository.nextOperation())?.payload).toMatchObject({ guidance: [], alerts: [] });
  await repository.close();
});

it('preserves legacy events without using a later snapshot and delivers independent visits', async () => {
  const { database } = setup();
  for (const migration of visitMigrations.slice(1))
    for (const sql of migration.statements) await database.exec(sql);
  const repository = createVisitRepository(database, true);
  for (const id of ['old', 'new']) {
    await saveVisitStep(
      repository,
      { ruleSetId: 'rules', evaluate: () => evaluation },
      { ...visit, id },
      { eg_semanas: 38 },
      () => id,
      () => visit.openedAt,
    );
  }
  await database.exec(
    "UPDATE ap_operation SET body=json_remove(body,'$.snapshot') WHERE visit_id='old'",
  );
  expect(await repository.nextOperation()).toMatchObject({ opId: 'new', snapshot: { id: 'new' } });
  expect(await repository.delivery()).toContainEqual(
    expect.objectContaining({ visitId: 'old', remaining: 1, state: 'pending' }),
  );
  await repository.close();
});

it('imports legacy site data and the durable outbox once without deleting its source', async () => {
  const source = setup();
  const destination = setup();
  for (const migration of visitMigrations.slice(1)) {
    for (const sql of migration.statements) {
      await source.database.exec(sql);
      await destination.database.exec(sql);
    }
  }
  const first = await saveVisitStep(
    source.repository,
    { ruleSetId: 'rules', evaluate: () => evaluation },
    visit,
    { eg_semanas: 38 },
    () => 'op-acknowledged',
    () => '2026-12-03T13:00:00Z',
  );
  if (first.kind !== 'saved') throw new Error('Expected persisted capture');
  await source.repository.nextOperation();
  await source.repository.prepareRequest('op-acknowledged', async () => 'protected-request');
  await source.repository.applyReceipt({
    opId: 'op-acknowledged',
    visitId: visit.id,
    state: 'APLICADA',
    resultVersion: 'v1',
  });
  await saveVisitStep(
    source.repository,
    { ruleSetId: 'rules', evaluate: () => evaluation },
    first.visit,
    { gestaciones: 2 },
    () => 'op-pending',
    () => '2026-12-03T14:00:00Z',
  );

  await importLegacyVisitPartition(
    source.database,
    destination.database,
    'ap-legacy-site.db',
    '2026-12-04T12:00:00Z',
  );
  await importLegacyVisitPartition(
    source.database,
    destination.database,
    'ap-legacy-site.db',
    '2026-12-04T12:01:00Z',
  );

  expect(await destination.repository.get(visit.id)).toMatchObject({
    subject: 'user',
    siteId: 'site',
    revision: 2,
  });
  expect(await destination.repository.nextOperation()).toMatchObject({ opId: 'op-pending' });
  expect(
    await destination.database.first<{ protected_request: string }>(
      'SELECT protected_request FROM ap_operation WHERE op_id = ?',
      ['op-acknowledged'],
    ),
  ).toEqual({ protected_request: 'protected-request' });
  expect(
    await destination.database.first<{ source_database: string }>(
      'SELECT source_database FROM ap_scope_import WHERE source_database = ?',
      ['ap-legacy-site.db'],
    ),
  ).toEqual({ source_database: 'ap-legacy-site.db' });
  expect(await source.repository.get(visit.id)).toMatchObject({ subject: 'user', siteId: 'site' });
  await source.repository.close();
  await destination.repository.close();
});

it('rolls back a capture if persisting its operation fails', async () => {
  const { repository, run } = setup();
  const write = run.getMockImplementation()!;
  run.mockImplementationOnce(write).mockImplementationOnce(async () => {
    throw new Error('disk full');
  });
  await expect(
    saveVisitStep(
      repository,
      { ruleSetId: 'rules', evaluate: () => evaluation },
      visit,
      {},
      () => 'op',
      () => visit.openedAt,
    ),
  ).rejects.toThrow('disk full');
  expect(await repository.get('visit')).toBeNull();
  expect(await repository.nextOperation()).toBeNull();
  await repository.close();
});

it('serializes concurrent saves and rejects a stale revision', async () => {
  const { repository } = setup();
  const save = () =>
    saveVisitStep(
      repository,
      { ruleSetId: 'rules', evaluate: () => evaluation },
      visit,
      {},
      () => 'op',
      () => visit.openedAt,
    );
  const results = await Promise.allSettled([save(), save()]);
  expect(results.map((result) => result.status)).toEqual(['fulfilled', 'rejected']);
  await repository.close();
});

it('keeps the same pending operation after a lost response and applies its original receipt once', async () => {
  const { repository } = setup();
  await saveVisitStep(
    repository,
    { ruleSetId: 'rules', evaluate: () => evaluation },
    visit,
    {},
    () => 'op',
    () => visit.openedAt,
  );
  const send = jest.fn().mockRejectedValueOnce(new Error('response lost')).mockResolvedValue({
    opId: 'op',
    visitId: 'visit',
    state: 'APLICADA',
    resultVersion: 'version1',
  });
  const sync = createVisitSync(repository, send, () => true);
  await expect(sync()).rejects.toThrow('response lost');
  const promise = sync();
  expect(sync()).toBe(promise);
  await promise;
  expect(send.mock.calls[0]![0]).toEqual(send.mock.calls[1]![0]);
  expect(await repository.nextOperation()).toBeNull();
  const receipt = {
    opId: 'op',
    visitId: 'visit',
    state: 'APLICADA' as const,
    resultVersion: 'version1',
  };
  await repository.applyReceipt(receipt);
  await expect(repository.applyReceipt({ ...receipt, resultVersion: 'other' })).rejects.toThrow(
    'RECEIPT_CHANGED',
  );
  await expect(repository.applyReceipt({ ...receipt, visitId: 'other' })).rejects.toThrow(
    'INVALID_RECEIPT',
  );
  await repository.close();
});

it('preserves the pending receipt if the owner loses access during transport', async () => {
  const { repository } = setup();
  await saveVisitStep(
    repository,
    { ruleSetId: 'rules', evaluate: () => evaluation },
    visit,
    {},
    () => 'op',
    () => visit.openedAt,
  );
  let authorized = true;
  const sync = createVisitSync(
    repository,
    async () => {
      authorized = false;
      return { opId: 'op', visitId: 'visit', state: 'APLICADA', resultVersion: 'v1' };
    },
    () => authorized,
  );
  await sync();
  expect(await repository.nextOperation()).toMatchObject({ opId: 'op' });
  await repository.close();
});

it('migrates an existing pending visit and resends the exact protected body after reopening SQLite', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'fvl-protected-sync-'));
  const path = join(directory, 'ap.sqlite');
  let { repository, database } = setup(path);
  try {
    await saveVisitStep(
      repository,
      { ruleSetId: 'rules', evaluate: () => evaluation },
      visit,
      {},
      () => 'op',
      () => visit.openedAt,
    );
    for (const sql of visitMigrations[1]!.statements) await database.exec(sql);
    const body = '{ "protectedPayload": "opaque test value" }';
    const protectOperation = jest.fn(async () => body);
    const received: string[] = [];
    const receipt = {
      operationId: 'op',
      visitId: 'visit',
      status: 'APPLIED',
      serverVersion: '1',
      receiptId: 'receipt',
      acknowledgedAt: visit.openedAt,
    };
    const client = create({
      adapter: async (config) => {
        expect(config.url).toBe('/ap/sync/operations');
        received.push(config.data as string);
        if (received.length === 1) throw new Error('response lost');
        const data = received.length === 2 ? { ...receipt, operationId: 'other-op' } : receipt;
        return {
          config,
          status: 200,
          statusText: 'OK',
          headers: {},
          data: { error: false, code: 'OK', data },
        };
      },
    });
    const sync = () =>
      createProtectedVisitSync({
        repository,
        client,
        protectOperation,
        authorized: () => true,
      });

    await expect(sync()()).rejects.toThrow('response lost');
    await repository.close();
    ({ repository, database } = setup(path, false));

    await expect(sync()()).rejects.toThrow('INVALID_RECEIPT');
    expect((await repository.get(visit.id))?.serverVersion).toBeNull();
    await sync()();
    expect(received).toEqual([body, body, body]);
    expect(protectOperation).toHaveBeenCalledTimes(1);
    expect(await repository.nextOperation()).toBeNull();
    expect((await repository.get(visit.id))?.serverVersion).toBe('1');
    const stored = await database.first<{ receipt: string }>(
      'SELECT receipt FROM ap_operation WHERE op_id = ?',
      ['op'],
    );
    expect(JSON.parse(stored!.receipt)).toMatchObject({ receiptId: receipt.receiptId });
  } finally {
    await repository.close();
    rmSync(directory, { recursive: true });
  }
});

it('keeps invalid captures out of the database and refuses mismatched resources or completed visits', async () => {
  const { repository } = setup();
  const resources = {
    ruleSetId: 'rules',
    evaluate: () => ({ ...evaluation, errors: ['Campo requerido'] }),
  };
  expect(
    (
      await saveVisitStep(
        repository,
        resources,
        visit,
        {},
        () => 'op',
        () => visit.openedAt,
      )
    ).kind,
  ).toBe('invalid');
  await expect(
    saveVisitStep(
      repository,
      { ...resources, ruleSetId: 'other' },
      visit,
      {},
      () => 'op',
      () => visit.openedAt,
    ),
  ).rejects.toThrow('RULE_VERSION_MISMATCH');
  await expect(
    saveVisitStep(
      repository,
      resources,
      { ...visit, completed: true },
      {},
      () => 'op',
      () => visit.openedAt,
    ),
  ).rejects.toThrow('VISIT_NOT_EDITABLE');
  await expect(resumeVisit(repository, 'missing')).rejects.toThrow('VISIT_UNAVAILABLE');
  await repository.close();
});

it('uses the acknowledged version for the next capture even if the form holds an older server version', async () => {
  const { repository } = setup();
  const first = await saveVisitStep(
    repository,
    { ruleSetId: 'rules', evaluate: () => evaluation },
    visit,
    {},
    () => 'op1',
    () => visit.openedAt,
  );
  if (first.kind !== 'saved') throw new Error('Expected persisted capture');
  await repository.nextOperation();
  await repository.applyReceipt({
    opId: 'op1',
    visitId: visit.id,
    state: 'APLICADA',
    resultVersion: 'v1',
  });
  await saveVisitStep(
    repository,
    { ruleSetId: 'rules', evaluate: () => evaluation },
    first.visit,
    {},
    () => 'op2',
    () => visit.openedAt,
  );
  expect(await repository.nextOperation()).toMatchObject({ opId: 'op2', baseVersion: 'v1' });
  await repository.close();
});

it('keeps closed visits with unsent operations and records the durable acknowledgement', async () => {
  const { repository, database } = setup();
  try {
    for (const migration of visitMigrations.slice(1))
      for (const sql of migration.statements) await database.exec(sql);
    await repository.save(
      { ...visit, revision: 1, closed: true },
      {
        schemaVersion: 1,
        opId: 'close',
        visitId: visit.id,
        baseVersion: null,
        type: 'CREATE_VISIT',
        payload: {
          episodeId: visit.episodeId,
          openedAt: visit.openedAt,
          screenId: visit.screen,
          ruleSetId: visit.ruleSetId,
          fields: {},
        },
      },
      0,
    );
    expect(await repository.list()).toEqual([]);
    expect(await repository.delivery()).toMatchObject([
      { state: 'pending', closed: true, remaining: 1 },
    ]);
    await repository.recordDeliveryProblem('close', 'failed');
    expect(await repository.delivery()).toMatchObject([{ state: 'failed', remaining: 1 }]);
    expect((await repository.nextOperation())?.snapshot?.closed).toBe(true);
    await repository.applyReceipt({
      opId: 'close',
      visitId: visit.id,
      state: 'APLICADA',
      resultVersion: '1',
    });
    expect(await repository.delivery()).toMatchObject([
      { state: 'sent', closed: true, remaining: 0 },
    ]);
  } finally {
    await repository.close();
  }
});

it('recovers a verified module after reopening SQLite and protects the prior copy against interrupted updates', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ap-offline-modules-test-'));
  const path = join(dir, 'db.sqlite');
  let connection = setup(path);
  const now = Date.parse('2026-12-03T12:00:00Z');
  const item = { contentId: 'admission', version: '1', mediaType: 'application/json' };
  const manifest = { items: [item], version: '1', validUntil: '2026-12-04T00:00:00Z' };
  const content = Uint8Array.from(
    Buffer.from(
      JSON.stringify({
        schemaVersion: '1.0',
        resourceType: 'ap-offline-module',
        title: 'Admisión',
        blocks: [{ kind: 'text', text: 'Módulo de prueba' }],
      }),
    ),
  );
  try {
    for (const migration of visitMigrations.slice(1))
      for (const sql of migration.statements) await connection.database.exec(sql);
    const bundle = await prepareOfflineModules(
      manifest,
      async () => content,
      'scope',
      'policy',
      () => now,
    );
    await connection.repository.replaceModuleBundle('site', JSON.stringify(bundle));
    await expect(
      prepareOfflineModules(
        { ...manifest, version: '2' },
        async () => {
          throw new Error('INTERRUPTED');
        },
        'scope',
        'policy',
        () => now,
      ),
    ).rejects.toThrow('INTERRUPTED');
    await connection.repository.close();
    connection = setup(path, false);
    const stored = await connection.repository.readModuleBundle('site');
    expect(usableModuleBundle(stored, 'scope', 'policy', now)?.modules[0]?.title).toBe('Admisión');
    expect(usableModuleBundle(stored, 'other', 'policy', now)).toBeNull();
    expect(usableModuleBundle(stored, 'scope', 'other', now)).toBeNull();
    expect(usableModuleBundle(stored, 'scope', 'policy', bundle.validUntil)).toBeNull();
    expect(await connection.repository.readModuleBundle('other-site')).toBeNull();
  } finally {
    await connection.repository.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it('preserves the prepared body and stops automatic resends when a version conflict is recorded', async () => {
  const { repository, database } = setup();
  try {
    for (const migration of visitMigrations.slice(1))
      for (const sql of migration.statements) await database.exec(sql);
    await saveVisitStep(
      repository,
      { ruleSetId: 'rules', evaluate: () => evaluation },
      visit,
      { eg_semanas: 38 },
      () => 'conflict-op',
      () => '2026-12-03T13:00:00Z',
    );
    const client = create({
      adapter: async () => {
        throw Object.assign(new Error('Conflict'), {
          isAxiosError: true,
          response: { status: 409 },
        });
      },
    });
    const protectOperation = jest.fn(async () => 'protected-payload');
    const submit = createProtectedVisitSync({
      repository,
      client,
      protectOperation,
      authorized: () => true,
      onDeliveryProblem: repository.recordDeliveryProblem,
      isConflicted: async (id) =>
        (await repository.delivery()).some((row) => row.visitId === id && row.state === 'conflict'),
    });
    await expect(submit()).rejects.toThrow('AP_SYNC_CONFLICT');
    // Queda retenida: el siguiente envío no la repite ni falla por ella.
    await expect(submit()).resolves.toBeUndefined();
    expect(protectOperation).toHaveBeenCalledTimes(1);
    expect(await repository.delivery()).toMatchObject([{ state: 'conflict', remaining: 1 }]);
    expect(await repository.nextOperation()).toBeNull();
    expect(await repository.get('visit')).toMatchObject({ fields: { eg_semanas: 38 } });
  } finally {
    await repository.close();
  }
});
