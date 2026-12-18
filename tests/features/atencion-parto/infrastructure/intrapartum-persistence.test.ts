import { DatabaseSync } from 'node:sqlite';
import { runMigrations } from '../../../../src/features/offline/infrastructure/migrations';
import type {
  SqlDatabase,
  SqlValue,
} from '../../../../src/features/offline/infrastructure/sql-database';
import { visitMigrations } from '../../../../src/features/atencion-parto/infrastructure/migrations';
import { createVisitRepository } from '../../../../src/features/atencion-parto/infrastructure/sqlite-visit-repository';
import { advanceIntrapartum } from '../../../../src/features/atencion-parto/application/intrapartum';
import { closeVisitLocally } from '../../../../src/features/atencion-parto/application/visit-lifecycle';
import type { Visit } from '../../../../src/features/atencion-parto/domain/visit';
import { testParameters } from '../../../support/rule-package';

const t = (time: string) => `2026-12-11T${time}:00-05:00`;
let clock = t('10:00');
const now = () => clock;
let seq = 0;
const id = () => `id-${++seq}`;

function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys=ON');
  const database: SqlDatabase = {
    exec: async (sql) => {
      sqlite.exec(sql);
    },
    run: async (sql: string, params: readonly SqlValue[] = []) => ({
      changes: Number(sqlite.prepare(sql).run(...params).changes),
    }),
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
    close: async () => sqlite.close(),
  };
  return { sqlite, database, repository: createVisitRepository(database) };
}

const opened = (): Visit => ({
  id: 'visit',
  episodeId: 'episode',
  subject: 'user',
  siteId: 'site',
  ruleSetId: 'rules',
  openedAt: t('06:00'),
  updatedAt: t('06:00'),
  screen: 'P-18',
  revision: 1,
  fields: { partos: 0, membranas: 'Rotas' },
  eligible: true,
  completed: false,
  closed: false,
  serverVersion: null,
  partogram: {
    id: 'pg',
    entries: [
      {
        id: 'e1',
        revision: 1,
        capturedAt: t('06:00'),
        recordedAt: t('06:00'),
        fields: { dilatacion: 6 },
      },
    ],
  },
});

async function seeded() {
  const ctx = setup();
  await runMigrations(ctx.database, visitMigrations, Date.now);
  const visit = opened();
  await ctx.repository.save(
    visit,
    {
      schemaVersion: 1,
      opId: 'op-open',
      visitId: visit.id,
      type: 'CREATE_VISIT',
      baseVersion: null,
      payload: {
        episodeId: 'episode',
        openedAt: visit.openedAt,
        screenId: 'P-18',
        fields: {},
        ruleSetId: 'rules',
        eventType: 'AP_PARTOGRAM_OPENED',
      },
    },
    0,
  );
  return { ...ctx, visit: (await ctx.repository.get('visit'))! };
}

it('migra una base en versión 5 sin perder visitas ni pendientes y crea las tablas nuevas', async () => {
  const { sqlite, database, repository } = setup();
  await runMigrations(database, visitMigrations.slice(0, 5), Date.now);
  sqlite.exec(`INSERT INTO ap_visit VALUES ('old', 1, '${t('05:00')}', 0, '{"id":"old"}')`);
  sqlite.exec(
    `INSERT INTO ap_operation(op_id, visit_id, body) VALUES ('op-old', 'old', '{"opId":"op-old"}')`,
  );
  await runMigrations(database, visitMigrations, Date.now);
  expect(sqlite.prepare('SELECT COUNT(*) n FROM ap_operation').get()).toEqual({ n: 1 });
  expect(await repository.get('old')).toEqual({ id: 'old' });
  const tables = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type IN ('table','index')")
    .all()
    .map((r) => (r as { name: string }).name);
  expect(tables).toEqual(
    expect.arrayContaining(['ap_clinical_fact', 'ap_protocol', 'ap_protocol_one_active']),
  );
});

it('guarda hechos con revisiones inmutables, los recupera y los envía en la copia acumulada', async () => {
  const { repository, sqlite, visit } = await seeded();
  clock = t('10:00');
  let current = await advanceIntrapartum(
    repository,
    visit,
    { kind: 'fact', type: 'amniotomia', at: t('09:00'), value: { realizada: true } },
    id,
    now,
    testParameters,
  );
  const factId = current.clinicalFacts![0]!.id;
  current = await advanceIntrapartum(
    repository,
    current,
    { kind: 'fact', type: 'amniotomia', at: t('09:05'), value: { realizada: true }, factId },
    id,
    now,
    testParameters,
  );
  current = await advanceIntrapartum(
    repository,
    current,
    { kind: 'fact', type: 'analgesia', at: t('09:10'), value: { tipo: 'Epidural' } },
    id,
    now,
    testParameters,
  );
  const reloaded = (await repository.get('visit'))!;
  expect(reloaded.clinicalFacts!.map((f) => [f.type, f.revision])).toEqual([
    ['amniotomia', 1],
    ['amniotomia', 2],
    ['analgesia', 1],
  ]);
  expect(sqlite.prepare('SELECT COUNT(*) n FROM ap_clinical_fact').get()).toEqual({ n: 3 });
  const stored = sqlite.prepare("SELECT body FROM ap_visit WHERE id='visit'").get() as {
    body: string;
  };
  expect(JSON.parse(stored.body).clinicalFacts).toBeUndefined();
  const last = sqlite
    .prepare('SELECT body FROM ap_operation ORDER BY sequence DESC LIMIT 1')
    .get() as { body: string };
  const operation = JSON.parse(last.body);
  expect(operation.payload).toMatchObject({
    eventType: 'AP_FACT_RECORDED',
    fields: { hecho_tipo: 'analgesia', tipo: 'Epidural' },
  });
  expect(operation.snapshot.clinicalFacts).toHaveLength(3);
  await expect(
    advanceIntrapartum(
      repository,
      current,
      { kind: 'fact', type: 'analgesia', at: t('11:00'), value: {} },
      id,
      now,
      testParameters,
    ),
  ).rejects.toThrow('INVALID_FACT_TIME');
  await expect(
    advanceIntrapartum(
      repository,
      current,
      { kind: 'fact', type: 'analgesia', at: t('09:00'), value: {}, factId },
      id,
      now,
      testParameters,
    ),
  ).rejects.toThrow('FACT_NOT_FOUND');
});

it('un fallo al guardar no deja hechos huérfanos', async () => {
  const { repository, sqlite, visit } = await seeded();
  await expect(
    advanceIntrapartum(
      repository,
      { ...visit, revision: 7 },
      { kind: 'fact', type: 'amniotomia', at: t('09:00'), value: {} },
      id,
      now,
      testParameters,
    ),
  ).rejects.toThrow('VISIT_CHANGED');
  expect(sqlite.prepare('SELECT COUNT(*) n FROM ap_clinical_fact').get()).toEqual({ n: 0 });
});

it('reanimación: un protocolo activo por tipo, reevaluación sin fallo lo termina y se recupera tras reabrir', async () => {
  const { repository, sqlite, visit } = await seeded();
  clock = t('10:00');
  let current = await advanceIntrapartum(
    repository,
    visit,
    { kind: 'start-protocol', type: 'reanimacion_fetal' },
    id,
    now,
    testParameters,
  );
  expect(current.screen).toBe('P-21');
  await expect(
    advanceIntrapartum(
      repository,
      current,
      { kind: 'start-protocol', type: 'reanimacion_fetal' },
      id,
      now,
      testParameters,
    ),
  ).rejects.toThrow('INTRAPARTUM_ACTION_NOT_AVAILABLE');
  expect(() =>
    sqlite
      .prepare(
        "INSERT INTO ap_protocol VALUES ('visit','other','reanimacion_fetal',1,NULL,NULL,'{}')",
      )
      .run(),
  ).toThrow(/UNIQUE/);
  expect((await repository.get('visit'))!.protocols).toEqual([
    {
      id: expect.any(String),
      type: 'reanimacion_fetal',
      startedAt: t('10:00'),
      endedAt: null,
      endReason: null,
    },
  ]);
  await expect(
    closeVisitLocally(repository, current, { kind: 'unknown' }, id, now),
  ).rejects.toThrow('ACTIVE_PROTOCOL_UNRESOLVED');
  clock = t('10:20');
  current = await advanceIntrapartum(
    repository,
    current,
    { kind: 'reassess', failed: false },
    id,
    now,
    testParameters,
  );
  const protocol = (await repository.get('visit'))!.protocols![0]!;
  expect(protocol).toMatchObject({ endedAt: t('10:20'), endReason: 'fallo_no' });
  current = await advanceIntrapartum(
    repository,
    current,
    { kind: 'start-protocol', type: 'reanimacion_fetal' },
    id,
    now,
    testParameters,
  );
  expect((await repository.get('visit'))!.protocols).toHaveLength(2);
});

it('reanimación con fallo: decisión de traslado prepara la remisión y permite volver', async () => {
  const { repository, visit } = await seeded();
  clock = t('10:00');
  let current = await advanceIntrapartum(
    repository,
    visit,
    { kind: 'start-protocol', type: 'reanimacion_fetal' },
    id,
    now,
    testParameters,
  );
  await expect(
    advanceIntrapartum(
      repository,
      current,
      { kind: 'after-failure', decision: 'traslado' },
      id,
      now,
      testParameters,
    ),
  ).rejects.toThrow('INTRAPARTUM_ACTION_NOT_AVAILABLE');
  clock = t('10:25');
  current = await advanceIntrapartum(
    repository,
    current,
    { kind: 'reassess', failed: true },
    id,
    now,
    testParameters,
  );
  current = await advanceIntrapartum(
    repository,
    current,
    { kind: 'after-failure', decision: 'traslado' },
    id,
    now,
    testParameters,
  );
  expect(current).toMatchObject({
    screen: 'P-25',
    fields: { origen_remision: 'P-21', desenlace_preparado: 'Remisión' },
  });
  expect(current.protocols![0]).toMatchObject({ endReason: 'traslado' });
  current = await advanceIntrapartum(
    repository,
    current,
    { kind: 'return-from-referral' },
    id,
    now,
    testParameters,
  );
  expect(current.screen).toBe('P-21');
});

it('parto inmediato tras fallo abre el expulsivo; el nacimiento exige hora y deja a la paciente como Puérpera', async () => {
  const { repository, visit } = await seeded();
  clock = t('10:00');
  let current = await advanceIntrapartum(
    repository,
    visit,
    { kind: 'start-protocol', type: 'reanimacion_fetal' },
    id,
    now,
    testParameters,
  );
  current = await advanceIntrapartum(
    repository,
    current,
    { kind: 'reassess', failed: true },
    id,
    now,
    testParameters,
  );
  current = await advanceIntrapartum(
    repository,
    current,
    { kind: 'after-failure', decision: 'parto_inmediato' },
    id,
    now,
    testParameters,
  );
  expect(current.screen).toBe('P-20');
  current = await advanceIntrapartum(
    repository,
    current,
    { kind: 'open-prolapse' },
    id,
    now,
    testParameters,
  );
  current = await advanceIntrapartum(
    repository,
    current,
    { kind: 'prolapse', confirmed: true },
    id,
    now,
    testParameters,
  );
  expect(current.fields).toMatchObject({
    prolapso_confirmado: true,
    hora_codigo_prolapso: t('10:00'),
  });
  current = await advanceIntrapartum(
    repository,
    current,
    { kind: 'fact', type: 'medida_prolapso', at: t('10:00'), value: { medida: 'Oxígeno' } },
    id,
    now,
    testParameters,
  );
  current = { ...current, screen: 'P-20' };
  await expect(
    advanceIntrapartum(
      repository,
      current,
      { kind: 'birth', achieved: true, at: null },
      id,
      now,
      testParameters,
    ),
  ).rejects.toThrow('BIRTH_TIME_REQUIRED');
  await expect(
    advanceIntrapartum(
      repository,
      current,
      { kind: 'birth', achieved: true, at: t('11:00') },
      id,
      now,
      testParameters,
    ),
  ).rejects.toThrow('INVALID_BIRTH_TIME');
});

it('prolapso: confirmación activa el código; descarte vuelve al origen o al tamizaje del ingreso', async () => {
  const { repository, visit } = await seeded();
  clock = t('10:00');
  let current = await advanceIntrapartum(
    repository,
    visit,
    { kind: 'open-prolapse' },
    id,
    now,
    testParameters,
  );
  expect(current).toMatchObject({ screen: 'P-22', fields: { origen_prolapso: 'P-18' } });
  current = await advanceIntrapartum(
    repository,
    current,
    { kind: 'prolapse', confirmed: false },
    id,
    now,
    testParameters,
  );
  expect(current).toMatchObject({
    screen: 'P-18',
    fields: { prolapso_confirmado: false, origen_prolapso: null },
  });
  expect(current.protocols ?? []).toEqual([]);
  const intake = {
    ...current,
    screen: 'P-22' as const,
    fields: {
      ...current.fields,
      prolapso_tamizaje: true,
      emergencia_abierta: true,
      sangrado_tamizaje: false,
    },
  };
  current = await advanceIntrapartum(
    repository,
    intake,
    { kind: 'prolapse', confirmed: false },
    id,
    now,
    testParameters,
  );
  expect(current).toMatchObject({
    screen: 'P-06',
    fields: { prolapso_tamizaje: false, emergencia_abierta: false },
  });
  const confirmed = await advanceIntrapartum(
    repository,
    { ...current, screen: 'P-22' },
    { kind: 'prolapse', confirmed: true },
    id,
    now,
    testParameters,
  );
  const referral = await advanceIntrapartum(
    repository,
    confirmed,
    { kind: 'referral', origin: 'prolapso' },
    id,
    now,
    testParameters,
  );
  expect(referral).toMatchObject({ screen: 'P-25', fields: { desenlace_preparado: 'Remisión' } });
  const closed = await closeVisitLocally(
    repository,
    referral,
    { kind: 'referral', at: t('10:00') },
    id,
    now,
  );
  expect(closed.protocols![0]).toMatchObject({ endReason: 'traslado' });
  expect((await repository.get('visit'))!.protocols![0]).toMatchObject({ endReason: 'traslado' });
});

it('nacimiento registrado termina los protocolos y cambia el tipo de paciente', async () => {
  const { repository, visit } = await seeded();
  clock = t('10:00');
  let current = await advanceIntrapartum(
    repository,
    visit,
    { kind: 'open', screen: 'P-21' },
    id,
    now,
    testParameters,
  );
  current = await advanceIntrapartum(
    repository,
    current,
    { kind: 'start-protocol', type: 'reanimacion_fetal' },
    id,
    now,
    testParameters,
  );
  current = await advanceIntrapartum(
    repository,
    current,
    { kind: 'open', screen: 'P-20' },
    id,
    now,
    testParameters,
  );
  current = await advanceIntrapartum(
    repository,
    current,
    { kind: 'birth', achieved: true, at: t('09:55') },
    id,
    now,
    testParameters,
  );
  expect(current.fields).toMatchObject({
    tipo_paciente: 'Puérpera',
    fecha_hora_nacimiento: t('09:55'),
  });
  expect(current.protocols![0]).toMatchObject({ endReason: 'nacimiento' });
  const notAchieved = await advanceIntrapartum(
    repository,
    current,
    { kind: 'birth', achieved: false, at: null },
    id,
    now,
    testParameters,
  );
  expect(notAchieved.clinicalFacts!.at(-1)!.value).toEqual({ logrado: false, hora: null });
  await expect(
    advanceIntrapartum(
      repository,
      { ...current, closed: true },
      { kind: 'open', screen: 'P-18' },
      id,
      now,
      testParameters,
    ),
  ).rejects.toThrow('INTRAPARTUM_NOT_AVAILABLE');
  await expect(
    advanceIntrapartum(
      repository,
      { ...current, screen: 'P-07' },
      { kind: 'open', screen: 'P-18' },
      id,
      now,
      testParameters,
    ),
  ).rejects.toThrow('INTRAPARTUM_ACTION_NOT_AVAILABLE');
  await expect(
    advanceIntrapartum(
      repository,
      current,
      { kind: 'return-from-referral' },
      id,
      now,
      testParameters,
    ),
  ).rejects.toThrow('INTRAPARTUM_ACTION_NOT_AVAILABLE');
});

it('la detención o el expulsivo preparan la remisión desde el partograma', async () => {
  const { repository, visit } = await seeded();
  const referral = await advanceIntrapartum(
    repository,
    visit,
    { kind: 'referral', origin: 'detencion' },
    id,
    now,
    testParameters,
  );
  expect(referral).toMatchObject({ screen: 'P-25', fields: { origen_remision: 'P-18' } });
  await expect(
    advanceIntrapartum(
      repository,
      visit,
      { kind: 'referral', origin: 'prolapso' },
      id,
      now,
      testParameters,
    ),
  ).rejects.toThrow('INTRAPARTUM_ACTION_NOT_AVAILABLE');
});

it('HU-32: solo el acuse de la operación de cierre cierra la visita y la retira de activas', async () => {
  const { repository, visit } = await seeded();
  clock = t('10:00');
  const receiptFor = async (opId: string, version: string) => {
    const operation = await repository.nextOperation();
    expect(operation?.opId).toBe(opId);
    await repository.applyReceipt({
      opId,
      visitId: 'visit',
      state: 'APLICADA',
      resultVersion: version,
      receiptId: `r-${opId}`,
      acknowledgedAt: t('10:05'),
    });
  };
  await receiptFor('op-open', '1');
  const pending = await closeVisitLocally(
    repository,
    visit,
    { kind: 'unknown' },
    () => 'op-close',
    now,
  );
  expect(pending).toMatchObject({ closed: false, closeConfirmation: 'pending' });
  expect(await repository.list()).toMatchObject([{ id: 'visit', closeConfirmation: 'pending' }]);
  await expect(
    advanceIntrapartum(
      repository,
      pending,
      { kind: 'open', screen: 'P-21' },
      id,
      now,
      testParameters,
    ),
  ).rejects.toThrow('INTRAPARTUM_NOT_AVAILABLE');
  await expect(
    closeVisitLocally(repository, pending, { kind: 'unknown' }, id, now),
  ).rejects.toThrow('VISIT_ALREADY_CLOSED');
  await receiptFor('op-close', '2');
  const confirmed = (await repository.get('visit'))!;
  expect(confirmed).toMatchObject({
    closed: true,
    serverVersion: '2',
    fields: { fecha_cierre_confirmado: t('10:05') },
  });
  expect(confirmed.closeConfirmation).toBeUndefined();
  expect(await repository.list()).toEqual([]);
});

it('HU-32: el acuse de otra operación no confirma un cierre pendiente', async () => {
  const { repository, visit } = await seeded();
  const pending = await closeVisitLocally(
    repository,
    visit,
    { kind: 'unknown' },
    () => 'op-close',
    now,
  );
  await repository.nextOperation();
  await repository.applyReceipt({
    opId: 'op-open',
    visitId: 'visit',
    state: 'APLICADA',
    resultVersion: '1',
  });
  expect(await repository.get('visit')).toMatchObject({
    closed: false,
    closeConfirmation: 'pending',
    serverVersion: '1',
  });
  expect(pending.closeConfirmation).toBe('pending');
});
