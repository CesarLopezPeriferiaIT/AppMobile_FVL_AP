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
import { parseClinicalParameters } from '../../../../src/features/atencion-parto/domain/clinical-parameters';
import { settleParameters } from '../../../../src/features/atencion-parto/infrastructure/parameter-copy';
import {
  activateParameters,
  activeParameters,
  hasActiveParameters,
  PARAMETERS_NOT_DOWNLOADED,
  resetParameters,
} from '../../../../src/features/atencion-parto/infrastructure/active-parameters';
import { testParameters, testRulePayload } from '../../../support/rule-package';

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

type Ctx = Awaited<ReturnType<typeof seeded>>;
const source = (testRulePayload as unknown as { parametros: Record<string, unknown> }).parametros;
const custom = parseClinicalParameters({ ...source, version: 'AP-param-1.2.0' });

async function postpartum(ctx: Ctx, params = testParameters) {
  const act = (visit: Visit, action: Parameters<typeof advanceIntrapartum>[2]) =>
    advanceIntrapartum(ctx.repository, visit, action, id, now, params);
  clock = t('10:01');
  let visit = await act(ctx.visit, { kind: 'open', screen: 'P-20' });
  visit = await act(visit, { kind: 'birth', achieved: true, at: t('10:00') });
  return { act, visit };
}

describe('HU-29 a HU-32 · alumbramiento, posparto, anticoncepción y egreso', () => {
  beforeEach(() => {
    clock = t('10:00');
    seq = 0;
  });

  it('CA-29-01/02: abre P-23 en fase Posparto y exige el uterotónico', async () => {
    const ctx = await seeded();
    await expect(
      advanceIntrapartum(
        ctx.repository,
        ctx.visit,
        { kind: 'open-placenta' },
        id,
        now,
        testParameters,
      ),
    ).rejects.toThrow('INTRAPARTUM_ACTION_NOT_AVAILABLE');
    const { act, visit: born } = await postpartum(ctx, custom);
    const opened = await act(born, { kind: 'open-placenta' });
    expect(opened).toMatchObject({ screen: 'P-23', fields: { fase: 'Posparto' } });
    for (const blocked of [
      { kind: 'postpartum-control', at: t('10:01'), value: { tono: 'Contraído' } },
      { kind: 'open-contraception' },
      { kind: 'open-discharge' },
      { kind: 'back-to-postpartum' },
    ] as const)
      await expect(act(opened, blocked)).rejects.toThrow('INTRAPARTUM_ACTION_NOT_AVAILABLE');
    await expect(act(opened, { kind: 'placenta', uterotonic: null, at: null })).rejects.toThrow(
      'UTEROTONIC_REQUIRED',
    );
    for (const at of [t('10:30'), t('09:59'), 'mañana'])
      await expect(
        act(opened, { kind: 'placenta', uterotonic: 'Oxitocina 10 UI IM', at }),
      ).rejects.toThrow('INVALID_PLACENTA_TIME');
    const placed = await act(opened, {
      kind: 'placenta',
      uterotonic: 'Oxitocina 10 UI IM',
      at: t('10:01'),
    });
    const facts = placed.clinicalFacts!.filter((f) =>
      ['uterotonico_alumbramiento', 'hora_alumbramiento'].includes(f.type),
    );
    expect(facts).toHaveLength(2);
    // RF-34.1: cada hecho guarda la versión de parámetros aplicada.
    expect(facts.every((f) => f.parametersVersion === 'AP-param-1.2.0')).toBe(true);
    const operation = ctx.sqlite
      .prepare('SELECT body FROM ap_operation ORDER BY rowid DESC LIMIT 1')
      .get() as { body: string };
    expect(JSON.parse(operation.body).payload.fields).toMatchObject({
      parametros_version: 'AP-param-1.2.0',
      uterotonico: 'Oxitocina 10 UI IM',
      hora: t('10:01'),
    });
    const reloaded = await ctx.repository.get('visit');
    expect(reloaded?.clinicalFacts?.map((f) => f.parametersVersion)).toContain('AP-param-1.2.0');
    const noTime = await act(placed, { kind: 'placenta', uterotonic: 'No administrado', at: null });
    expect(noTime.fields.uterotonico_alumbramiento).toBe('No administrado');
  });

  it('CA-30: controles con tono obligatorio, TAS > TAD, dolor 0 a 10 y hora válida', async () => {
    const ctx = await seeded();
    const { act, visit: born } = await postpartum(ctx);
    clock = t('10:20');
    let visit = await act(born, { kind: 'open-placenta' });
    visit = await act(visit, { kind: 'placenta', uterotonic: 'Oxitocina 10 UI IM', at: null });
    const control = (value: Record<string, unknown>, at = t('10:15')) =>
      act(visit, { kind: 'postpartum-control', at, value: value as never });
    await expect(control({})).rejects.toThrow('TONE_REQUIRED');
    await expect(control({ tono: 'Contraído', tas: 85, tad: 90 })).rejects.toThrow(
      'BLOOD_PRESSURE_INVALID',
    );
    await expect(control({ tono: 'Contraído', dolor: 11 })).rejects.toThrow('PAIN_OUT_OF_RANGE');
    await expect(control({ tono: 'Contraído', dolor: 'x' })).rejects.toThrow('PAIN_OUT_OF_RANGE');
    await expect(control({ tono: 'Contraído' }, t('09:59'))).rejects.toThrow('INVALID_FACT_TIME');
    await expect(control({ tono: 'Contraído' }, t('10:30'))).rejects.toThrow('INVALID_FACT_TIME');
    visit = await control({
      tono: 'Blando',
      tas: 110,
      tad: 70,
      dolor: 3,
      sangrado_aumentado: true,
    });
    expect(visit.clinicalFacts?.at(-1)).toMatchObject({
      type: 'control_posparto',
      clinicalAt: t('10:15'),
      value: {
        tono: 'Blando',
        tas: 110,
        tad: 70,
        dolor: 3,
        sangrado_aumentado: true,
        lactancia: null,
      },
      parametersVersion: 'AP-param-1.0.0',
    });
    visit = await control({ tono: 'Contraído' }, t('10:20'));
    expect(visit.clinicalFacts?.at(-1)?.value).toMatchObject({
      tas: null,
      dolor: null,
      sangrado_aumentado: false,
    });
  });

  it('CA-31: evaluación de anticoncepción con categorías calculadas y método elegido', async () => {
    const ctx = await seeded();
    const { act, visit: born } = await postpartum(ctx);
    clock = t('10:10');
    let visit = await act(born, { kind: 'open-placenta' });
    visit = await act(visit, {
      kind: 'placenta',
      uterotonic: 'Oxitocina 10 UI IM',
      at: t('10:05'),
    });
    visit = await act(visit, { kind: 'open-contraception' });
    expect(visit.screen).toBe('P-24');
    const evaluate = (input: Partial<Record<'sepsis' | 'lactancia' | 'tev' | 'chosen', unknown>>) =>
      act(visit, {
        kind: 'contraception',
        sepsis: null,
        lactancia: null,
        tev: null,
        chosen: null,
        ...input,
      } as never);
    await expect(evaluate({})).rejects.toThrow('SEPSIS_REQUIRED');
    await expect(evaluate({ sepsis: false, chosen: 'Otro' })).rejects.toThrow('METHOD_INVALID');
    visit = await evaluate({
      sepsis: true,
      lactancia: 'Con lactancia',
      tev: true,
      chosen: 'DIU cobre',
    });
    expect(visit.clinicalFacts?.at(-1)?.value).toMatchObject({
      sepsis: true,
      lactancia: null,
      tev: null,
      categoria_diu: 4,
      categoria_metodo: 4,
    });
    visit = await evaluate({
      sepsis: false,
      lactancia: 'Sin lactancia',
      tev: true,
      chosen: 'Anticonceptivos orales combinados',
    });
    expect(visit.clinicalFacts?.at(-1)?.value).toMatchObject({
      categoria_diu: 2,
      categoria_orales_combinados: 4,
      categoria_metodo: 4,
      metodo_elegido: 'Anticonceptivos orales combinados',
    });
    visit = await evaluate({ sepsis: false });
    expect(visit.clinicalFacts?.at(-1)?.value).toMatchObject({
      categoria_diu: 2,
      categoria_metodo: null,
    });
    expect(visit.clinicalFacts?.at(-1)?.value).not.toHaveProperty('categoria_implante');
    visit = await act(visit, { kind: 'back-to-postpartum' });
    expect(visit.screen).toBe('P-23');
  });

  it('CA-32: egreso con validaciones, hecho egreso y cierre pendiente hasta el acuse', async () => {
    const ctx = await seeded();
    const { act, visit: born } = await postpartum(ctx);
    clock = t('10:30');
    let visit = await act(born, { kind: 'open-placenta' });
    visit = await act(visit, { kind: 'placenta', uterotonic: 'Oxitocina 10 UI IM', at: null });
    visit = await act(visit, { kind: 'open-contraception' });
    visit = await act(visit, { kind: 'open-discharge' });
    expect(visit).toMatchObject({
      screen: 'P-25',
      fields: { origen_egreso: 'P-24', desenlace_preparado: 'Parto y puerperio inmediato' },
    });
    visit = await act(visit, { kind: 'back-to-postpartum' });
    expect(visit).toMatchObject({ screen: 'P-24', fields: { origen_egreso: null } });
    visit = await act(visit, { kind: 'back-to-postpartum' });
    expect(visit.screen).toBe('P-23');
    visit = await act(visit, { kind: 'open-discharge' });
    const close = (closure: Record<string, unknown>, target = visit) =>
      closeVisitLocally(
        ctx.repository,
        target,
        { kind: 'discharge', at: null, destination: null, education: [], ...closure } as never,
        id,
        now,
        'AP-param-1.0.0',
      );
    await expect(close({ outcome: 'Otro' })).rejects.toThrow('DISCHARGE_OUTCOME');
    await expect(close({ outcome: 'Remisión', destination: ' ' })).rejects.toThrow(
      'DISCHARGE_DESTINATION',
    );
    await expect(close({ outcome: 'Remisión', destination: 'x'.repeat(201) })).rejects.toThrow(
      'DISCHARGE_DESTINATION_TOO_LONG',
    );
    await expect(close({ outcome: 'Remisión', destination: 'HUV' })).rejects.toThrow(
      'TRANSFER_TIME_REQUIRED',
    );
    await expect(
      close({ outcome: 'Parto y puerperio inmediato' }, { ...visit, screen: 'P-23' }),
    ).rejects.toThrow('INVALID_DISCHARGE');
    const closed = await close({
      outcome: 'Parto y puerperio inmediato',
      education: ['Signos de alarma', 'Lactancia materna'],
    });
    expect(closed).toMatchObject({
      closed: false,
      closeConfirmation: 'pending',
      fields: {
        desenlace: 'Parto y puerperio inmediato',
        destino_motivo: null,
        educacion_entregada: 'Signos de alarma; Lactancia materna',
        parametros_version: 'AP-param-1.0.0',
      },
    });
    expect(closed.clinicalFacts?.at(-1)).toMatchObject({
      type: 'egreso',
      parametersVersion: 'AP-param-1.0.0',
      value: { desenlace: 'Parto y puerperio inmediato' },
    });
    await expect(act(closed, { kind: 'call-attempt', reason: 'x', number: '123' })).rejects.toThrow(
      'INTRAPARTUM_NOT_AVAILABLE',
    );
  });

  it('CA-32: remisión desde P-25 con destino, hora de salida y protocolos terminados', async () => {
    const ctx = await seeded();
    const { act, visit: born } = await postpartum(ctx);
    clock = t('10:30');
    let visit = await act(born, { kind: 'open-placenta' });
    visit = await act(visit, { kind: 'placenta', uterotonic: 'Oxitocina 10 UI IM', at: null });
    visit = await act(visit, { kind: 'open-discharge' });
    expect(visit.fields.origen_egreso).toBe('P-23');
    visit = {
      ...visit,
      protocols: [
        { id: 'p', type: 'prolapso', startedAt: t('10:10'), endedAt: null, endReason: null },
      ],
    } as Visit;
    const closed = await closeVisitLocally(
      ctx.repository,
      visit,
      {
        kind: 'discharge',
        outcome: 'Remisión',
        at: t('10:25'),
        destination: ' HUV, hemorragia ',
        education: [],
      },
      id,
      now,
    );
    expect(closed.fields).toMatchObject({
      desenlace: 'Remisión',
      destino_motivo: 'HUV, hemorragia',
      hora_salida_traslado: t('10:25'),
      fecha_hora_remision: t('10:25'),
    });
    expect(closed.protocols?.[0]).toMatchObject({ endReason: 'traslado' });
    expect(closed.clinicalFacts?.at(-1)).not.toHaveProperty('parametersVersion');
  });
});

describe('HU-33 · intento de llamada', () => {
  it('registra el intento como no confirmatorio, incluso en una visita no elegible', async () => {
    const ctx = await seeded();
    clock = t('10:00');
    const visit = { ...ctx.visit, eligible: false };
    await expect(
      advanceIntrapartum(
        ctx.repository,
        visit,
        { kind: 'call-attempt', reason: ' ', number: '123' },
        id,
        now,
        testParameters,
      ),
    ).rejects.toThrow('CALL_ATTEMPT_INVALID');
    await expect(
      advanceIntrapartum(
        ctx.repository,
        visit,
        { kind: 'call-attempt', reason: 'x', number: 'abc' },
        id,
        now,
        testParameters,
      ),
    ).rejects.toThrow('CALL_ATTEMPT_INVALID');
    const saved = await advanceIntrapartum(
      ctx.repository,
      visit,
      { kind: 'call-attempt', reason: ` ${'m'.repeat(250)} `, number: '+57 (2) 331-9090' },
      id,
      now,
      testParameters,
    );
    expect(saved.clinicalFacts?.at(-1)).toMatchObject({
      type: 'intento_llamada',
      clinicalAt: t('10:00'),
      value: { numero: '+57 (2) 331-9090', no_confirmatorio: true },
    });
    expect(String(saved.clinicalFacts?.at(-1)?.value.motivo)).toHaveLength(200);
    await expect(
      advanceIntrapartum(ctx.repository, visit, { kind: 'open-placenta' }, id, now, testParameters),
    ).rejects.toThrow('INTRAPARTUM_NOT_AVAILABLE');
  });
});

describe('HU-34 · copia local de parámetros', () => {
  afterEach(() => activateParameters(testParameters));

  it('activa y guarda los verificados; sin ellos usa la copia válida y, sin copia, bloquea AP', async () => {
    const ctx = await seeded();
    const base = { ruleSetId: 'rules', evaluate: jest.fn() };
    const published = { ...source, version: 'AP-param-1.3.0' };
    await settleParameters(ctx.repository, 'site', {
      ...base,
      parameters: parseClinicalParameters(published),
      parametersSource: published,
    });
    expect(activeParameters().version).toBe('AP-param-1.3.0');
    // CA-HU-34-03: otra sesión sin parámetros publicados (p. ej. sin conexión) usa la copia guardada.
    resetParameters();
    await settleParameters(ctx.repository, 'site', base);
    expect(activeParameters().version).toBe('AP-param-1.3.0');
    // La copia es por sede y no se mezcla con la copia de módulos.
    expect(await ctx.repository.readModuleBundle('site')).toBeNull();
    // Sin copia de la sede ni parámetros publicados válidos no hay valores propios de la app.
    await expect(settleParameters(ctx.repository, 'other', base)).rejects.toThrow(
      PARAMETERS_NOT_DOWNLOADED,
    );
    expect(hasActiveParameters()).toBe(false);
    expect(() => activeParameters()).toThrow(PARAMETERS_NOT_DOWNLOADED);
    await ctx.repository.replaceParameterCopy('site', '{"schema":"otro"}');
    await expect(settleParameters(ctx.repository, 'site', base)).rejects.toThrow(
      PARAMETERS_NOT_DOWNLOADED,
    );
    expect(hasActiveParameters()).toBe(false);
  });

  it('sin poder leer la copia local tampoco usa valores propios', async () => {
    const failing = {
      readParameterCopy: async () => {
        throw new Error('sqlite');
      },
      replaceParameterCopy: jest.fn(),
    };
    await expect(
      settleParameters(failing, 'site', { ruleSetId: 'rules', evaluate: jest.fn() }),
    ).rejects.toThrow(PARAMETERS_NOT_DOWNLOADED);
    expect(failing.replaceParameterCopy).not.toHaveBeenCalled();
  });
});
