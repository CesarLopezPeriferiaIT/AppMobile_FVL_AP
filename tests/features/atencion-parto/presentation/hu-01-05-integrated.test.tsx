import { advanceLabor } from '../../../../src/features/atencion-parto/application/partogram';
import {
  currentEntries,
  laborDestination,
} from '../../../../src/features/atencion-parto/domain/partogram';
import type { VisitOperation } from '../../../../src/features/atencion-parto/domain/sync-contract';
import { REFERRAL_GROUPS } from '../../../../src/features/atencion-parto/domain/referral-criteria';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fireEvent, render, screen, cleanup } from '@testing-library/react-native';
import { VisitStepForm } from '../../../../src/features/atencion-parto/presentation/visit-step-form';
import { createRulesAdapter } from '../../../../src/features/atencion-parto/infrastructure/rules-adapter';
import { createVisitRepository } from '../../../../src/features/atencion-parto/infrastructure/sqlite-visit-repository';
import { visitMigrations } from '../../../../src/features/atencion-parto/infrastructure/migrations';
import { saveVisitStep } from '../../../../src/features/atencion-parto/application/save-visit-step';
import {
  closeVisitLocally,
  markVisitClosePending,
  returnToHemorrhageProtocol,
} from '../../../../src/features/atencion-parto/application/visit-lifecycle';
import { createVisitSync } from '../../../../src/features/atencion-parto/application/sync-visits';
import { resumeVisit } from '../../../../src/features/atencion-parto/application/resume-visit';
import type { SqlDatabase } from '../../../../src/features/offline/infrastructure/sql-database';
import type { Visit, Capture } from '../../../../src/features/atencion-parto/domain/visit';

jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('../../../../src/features/authentication/infrastructure/auth-services', () => ({
  getAuthServices: () => ({
    catalog: {
      departments: async () => [],
      municipalities: async () => [],
    },
  }),
}));

// Local integration only: real forms, motor and SQLite; no native encryption or institutional identity.
const now = () => '2026-12-03T12:00:00Z';
const rules = createRulesAdapter('AP-base-1.5.0', now);
const eligible = {
  eg_semanas: 38,
  eg_dias: 2,
  embarazo_gemelar: false,
  cesarea_previa: false,
  presentacion: 'Cefálica',
};
const admission = {
  fecha_nacimiento: '2000-05-10',
  fecha_ingreso: now(),
  gestaciones: 1,
  partos: 0,
  cesareas: 0,
  abortos: 0,
};
const vitals = {
  tas: 120,
  tad: 80,
  fc_materna: 80,
  fr: 18,
  temperatura: 37,
  spo2: 98,
  peso_kg: 70,
  talla_cm: 160,
};
const fetal = {
  fcf: 140,
  variabilidad: 'Normal',
  aceleraciones: 'Presentes',
  desaceleraciones: 'Ninguna',
  categoria_fetal: 'I',
};
const triage = { sangrado_tamizaje: false, prolapso_tamizaje: false };
const gyn = {
  trabajo_parto_confirmado: true,
  contracciones_10: 3,
  duracion_contracciones: 40,
  dilatacion: 4,
};
const selectionFields = new Set([
  'presentacion',
  'categoria_fetal',
  'variabilidad',
  'aceleraciones',
  'desaceleraciones',
  'membranas',
]);

function open(path: string) {
  const sqlite = new DatabaseSync(path);
  sqlite.exec('PRAGMA foreign_keys=ON');
  const database: SqlDatabase = {
    exec: async (sql) => {
      sqlite.exec(sql);
    },
    run: async (sql, params = []) => ({
      changes: Number(sqlite.prepare(sql).run(...params).changes),
    }),
    all: async <T,>(sql: string, params: readonly (string | number | null)[] = []) =>
      sqlite.prepare(sql).all(...params) as T[],
    first: async <T,>(sql: string, params: readonly (string | number | null)[] = []) =>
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
  return { sqlite, repository: createVisitRepository(database) };
}

it('HU-01/02/04/05/06/07 captures through real forms and HU-03 resumes after closing and reopening a SQLite file', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fvl-hu-integration-'));
  const path = join(dir, 'visits.sqlite');
  let connection = open(path);
  let operation = 0;
  let visit: Visit = {
    id: 'fixture-visit',
    episodeId: 'fixture-episode',
    subject: 'fixture-user',
    siteId: 'fixture-site',
    ruleSetId: rules.ruleSetId,
    openedAt: now(),
    updatedAt: now(),
    screen: 'P-01',
    revision: 0,
    fields: {},
    eligible: null,
    completed: false,
    closed: false,
    serverVersion: null,
  };
  try {
    for (const index of [0, 4])
      for (const sql of visitMigrations[index]!.statements) connection.sqlite.exec(sql);
    for (const input of [eligible, admission, vitals, fetal, triage, gyn]) {
      const save = jest.fn(async (fields: Capture) => {
        const result = await saveVisitStep(
          connection.repository,
          rules,
          visit,
          fields,
          () => `fixture-op-${++operation}`,
          now,
        );
        expect(result.kind).toBe('saved');
        if (result.kind === 'saved') visit = result.visit;
      });
      await render(
        <VisitStepForm
          screen={visit.screen}
          initial={visit.screen === 'P-02' ? { ...visit.fields, ...admission } : visit.fields}
          busy={false}
          onSave={save}
        />,
      );
      for (const [name, value] of Object.entries(input)) {
        if (visit.screen === 'P-02' && ['fecha_nacimiento', 'fecha_ingreso'].includes(name))
          continue;
        if (selectionFields.has(name)) {
          await fireEvent.press(screen.getByTestId(`ap-${name}-select`));
          await fireEvent.press(
            screen.getByRole('button', {
              name:
                name === 'presentacion'
                  ? `${value} (de cabeza)`
                  : name === 'variabilidad'
                    ? `${value} (11 a 25)`
                    : String(value),
            }),
          );
        } else if (typeof value === 'boolean')
          await fireEvent.press(screen.getByTestId(`ap-${name}-${String(value)}`));
        else await fireEvent.changeText(screen.getByTestId(`ap-${name}-input`), String(value));
      }
      await fireEvent.press(screen.getByTestId('ap-save-step'));
      expect(save).toHaveBeenCalledTimes(1);
      await cleanup();
      const pending = await connection.repository.nextOperation();
      await connection.repository.close();
      connection = open(path);
      expect(await connection.repository.nextOperation()).toEqual(pending);
      expect(await resumeVisit(connection.repository, visit.id)).toEqual(visit);
    }
    expect(visit).toMatchObject({
      revision: 6,
      screen: 'P-07',
      completed: false,
      closed: false,
      eligible: true,
    });
    expect(visit.fields).toMatchObject({
      ...eligible,
      ...admission,
      ...vitals,
      ...fetal,
      ...triage,
      ...gyn,
      edad_anios: 26,
      paridad: 'Nulípara',
      tipo_paciente: 'Embarazada',
      tamizaje: 'Ambos negativos',
    });
    await render(
      <VisitStepForm
        screen="P-07"
        initial={visit.fields}
        busy={false}
        onSave={async (fields) => {
          const result = await saveVisitStep(
            connection.repository,
            rules,
            visit,
            fields,
            () => `fixture-op-${++operation}`,
            now,
          );
          expect(result.kind).toBe('saved');
          if (result.kind === 'saved') visit = result.visit;
        }}
      />,
    );
    for (const group of REFERRAL_GROUPS) {
      if (group.id !== 'base') await fireEvent.press(screen.getByTestId(`ap-referral-${group.id}`));
      await fireEvent.press(screen.getByTestId(`ap-${group.noneKey}`));
    }
    await fireEvent.press(screen.getByTestId('ap-save-step'));
    await cleanup();
    expect(visit).toMatchObject({
      screen: 'P-07',
      revision: 7,
      completed: true,
      fields: { criterio_remision: false, clasificacion: 'Verde', ...gyn },
    });
    expect(await connection.repository.list()).toHaveLength(1);
    expect(
      connection.sqlite.prepare('SELECT COUNT(*) AS count FROM ap_operation').get(),
    ).toMatchObject({ count: 7 });
    // A server-confirmed closed visit must leave the active list and cannot resume.
    const closed = { ...visit, closed: true };
    connection.sqlite
      .prepare('UPDATE ap_visit SET closed = 1, body = ? WHERE id = ?')
      .run(JSON.stringify(closed), visit.id);
    expect(await connection.repository.list()).toEqual([]);
    await expect(resumeVisit(connection.repository, visit.id)).rejects.toThrow('VISIT_UNAVAILABLE');
  } finally {
    await cleanup();
    await connection.repository.close();
    rmSync(dir, { recursive: true });
  }
}, 30_000);

it.each(['classification', 'referral', 'prolapse', 'double positive'] as const)(
  'keeps the HU-06–HU-11 %s path across SQLite reopen and drains the queue on reconnect',
  async (pathType) => {
    const dir = mkdtempSync(join(tmpdir(), 'fvl-hu-06-11-offline-'));
    let connection = open(join(dir, 'visits.sqlite'));
    let sequence = 0;
    const nextId = () => String(++sequence);
    let visit: Visit = {
      id: 'offline-visit',
      subject: 'fixture-user',
      siteId: 'fixture-site',
      episodeId: 'offline-episode',
      ruleSetId: rules.ruleSetId,
      openedAt: now(),
      updatedAt: now(),
      screen: 'P-01',
      revision: 0,
      fields: {},
      eligible: null,
      completed: false,
      closed: false,
      serverVersion: null,
    };
    const reopen = async () => {
      await connection.repository.close();
      connection = open(join(dir, 'visits.sqlite'));
      visit = (await connection.repository.get(visit.id))!;
    };
    const save = async (fields: Capture, screen: Visit['screen'], prepareReferral = false) => {
      const result = await saveVisitStep(
        connection.repository,
        rules,
        visit,
        fields,
        nextId,
        now,
        visit.screen,
        prepareReferral,
      );
      if (result.kind === 'invalid') throw new Error(result.evaluation.errors.join(', '));
      visit = result.visit;
      await reopen();
      expect(visit.screen).toBe(screen);
      expect(visit.closed).toBe(false);
    };
    try {
      for (const migration of visitMigrations) {
        for (const sql of migration.statements) connection.sqlite.exec(sql);
      }
      await save(eligible, 'P-02');
      await save(admission, 'P-03');
      await save(vitals, 'P-05');
      await save(fetal, 'P-06');
      expect(visit.fields.categoria_fetal).toBe('I');
      if (pathType === 'classification') {
        await save(triage, 'P-04');
        await save(gyn, 'P-07');
        await save(
          Object.fromEntries(REFERRAL_GROUPS.map(({ noneKey }) => [noneKey, true])),
          'P-07',
        );
        expect(visit.fields.clasificacion).toBe('Verde');
      } else if (pathType === 'referral') {
        await save({ sangrado_tamizaje: true, prolapso_tamizaje: false }, 'P-09');
        await save({ ecografia_placenta: 'Placenta previa', rh_materno: 'Negativo' }, 'P-25', true);
        expect(visit.alerts?.join(' ')).toMatch(/No retrase el traslado/);
        visit = await returnToHemorrhageProtocol(connection.repository, visit, nextId, now);
        await reopen();
        expect(visit.screen).toBe('P-09');
        expect(visit.fields.ecografia_placenta).toBe('Placenta previa');
        await save({}, 'P-25', true);
        visit = await closeVisitLocally(
          connection.repository,
          visit,
          { kind: 'referral', at: now() },
          nextId,
          now,
        );
        await reopen();
        // HU-32 (2A): cerrada solo con el acuse; hasta entonces, cierre pendiente.
        expect(visit).toMatchObject({
          screen: 'P-25',
          closed: false,
          closeConfirmation: 'pending',
          fields: { desenlace: 'Remisión' },
        });
      } else if (pathType === 'prolapse') {
        await save({ prolapso_tamizaje: true }, 'P-22');
        expect(visit.fields.emergencia_abierta).toBe(true);
        await save({ prolapso_confirmado: false }, 'P-06');
        expect(visit.fields.prolapso_tamizaje).toBe(false);
      } else {
        await save({ sangrado_tamizaje: true, prolapso_tamizaje: true }, 'P-06');
        expect(visit.fields).toMatchObject({ sangrado_tamizaje: true, prolapso_tamizaje: true });
        expect(visit.alerts?.join(' ')).toMatch(/hemorragia/i);
        expect(visit.alerts?.join(' ')).toMatch(/prolapso/i);
      }
      expect(await connection.repository.delivery()).toMatchObject([
        { state: 'pending', remaining: sequence },
      ]);
      let connected = false;
      let sent = 0;
      const sync = createVisitSync(
        connection.repository,
        async (operation) => {
          expect(operation.snapshot?.revision).toBe(++sent);
          expect(operation.baseVersion).toBe(sent === 1 ? null : String(sent - 1));
          return {
            opId: operation.opId,
            visitId: operation.visitId,
            state: 'APLICADA',
            resultVersion: String(sent),
          };
        },
        () => connected,
      );
      await sync();
      expect(sent).toBe(0);
      connected = true;
      await sync();
      expect(sent).toBe(sequence);
      expect(await connection.repository.delivery()).toMatchObject([
        { state: 'sent', remaining: 0 },
      ]);
    } finally {
      await connection.repository.close();
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

it('HU-03 persists a pending closure across SQLite reopen and closes locally as unknown', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fvl-hu-closure-'));
  const path = join(dir, 'visits.sqlite');
  let connection = open(path);
  const visit: Visit = {
    id: 'closure-visit',
    episodeId: 'closure-episode',
    subject: 'fixture-user',
    siteId: 'fixture-site',
    ruleSetId: rules.ruleSetId,
    openedAt: now(),
    updatedAt: now(),
    screen: 'P-04',
    revision: 0,
    fields: { eg_semanas: 38, eg_dias: 2 },
    eligible: true,
    completed: true,
    closed: false,
    serverVersion: null,
  };
  try {
    for (const index of [0, 4])
      for (const sql of visitMigrations[index]!.statements) connection.sqlite.exec(sql);
    await connection.repository.save(
      visit,
      {
        schemaVersion: 1,
        opId: 'closure-create-op',
        visitId: visit.id,
        type: 'CREATE_VISIT',
        baseVersion: null,
        payload: {
          episodeId: visit.episodeId,
          openedAt: visit.openedAt,
          screenId: 'P-04',
          fields: visit.fields,
          ruleSetId: visit.ruleSetId,
        },
      },
      0,
    );
    const pending = await markVisitClosePending(
      connection.repository,
      visit,
      () => 'closure-pending-op',
      now,
    );
    expect(pending.closePending).toBe(true);
    await connection.repository.close();
    connection = open(path);
    const restored = await resumeVisit(connection.repository, visit.id);
    expect(restored.closePending).toBe(true);
    expect(restored.fields.cierre_pendiente).toBe(true);
    const closed = await closeVisitLocally(
      connection.repository,
      restored,
      { kind: 'unknown' },
      () => 'closure-final-op',
      now,
    );
    expect(closed).toMatchObject({
      closed: false,
      closeConfirmation: 'pending',
      closePending: false,
    });
    expect(closed.fields).toMatchObject({ desenlace: 'Se desconoce', visita_cerrada: true });
    // Sigue en activas con «Cierre pendiente de confirmación» hasta el acuse (HU-32, 2A).
    expect(await connection.repository.list()).toMatchObject([
      { id: closed.id, closeConfirmation: 'pending' },
    ]);
    expect(
      connection.sqlite.prepare('SELECT COUNT(*) AS count FROM ap_operation').get(),
    ).toMatchObject({ count: 3 });
  } finally {
    await connection.repository.close();
    rmSync(dir, { recursive: true });
  }
}, 30_000);

it('HU-01 closes a noneligible intake as No elegible and excludes it from active visits', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fvl-hu-noeligible-'));
  const path = join(dir, 'visits.sqlite');
  const connection = open(path);
  let operation = 0;
  const visit: Visit = {
    id: 'noeligible-visit',
    episodeId: 'noeligible-episode',
    subject: 'fixture-user',
    siteId: 'fixture-site',
    ruleSetId: rules.ruleSetId,
    openedAt: now(),
    updatedAt: now(),
    screen: 'P-01',
    revision: 0,
    fields: {},
    eligible: null,
    completed: false,
    closed: false,
    serverVersion: null,
  };
  try {
    for (const index of [0, 4])
      for (const sql of visitMigrations[index]!.statements) connection.sqlite.exec(sql);
    const saved = await saveVisitStep(
      connection.repository,
      rules,
      visit,
      { ...eligible, eg_semanas: 36, eg_dias: 6 },
      () => `noeligible-op-${++operation}`,
      now,
    );
    expect(saved.kind).toBe('saved');
    if (saved.kind !== 'saved') return;
    expect(saved.visit).toMatchObject({ eligible: false, completed: true });
    const closed = await closeVisitLocally(
      connection.repository,
      saved.visit,
      { kind: 'not-eligible' },
      () => `noeligible-op-${++operation}`,
      now,
    );
    expect(closed.fields.desenlace).toBe('No elegible');
    expect(await connection.repository.list()).toMatchObject([{ closeConfirmation: 'pending' }]);
  } finally {
    await connection.repository.close();
    rmSync(dir, { recursive: true });
  }
}, 30_000);

it.each([
  [{ ...eligible, eg_semanas: 37, eg_dias: 0 }, true],
  [{ ...eligible, eg_semanas: 36, eg_dias: 6 }, false],
  [{ ...eligible, cesarea_previa: true }, false],
  [{ ...eligible, presentacion: 'Podálica' }, false],
  [{ ...eligible, presentacion: 'Transversa' }, false],
] as const)('HU-01 preserves boundary eligibility for %j', (input, expected) => {
  expect(rules.evaluate('P-01', input).eligible).toBe(expected);
});

it('HU-04 accepts the explicit missing-equipment exceptions', () => {
  expect(
    rules.evaluate('P-03', {
      ...vitals,
      spo2: null,
      sin_pulsioximetro: true,
      peso_kg: null,
      talla_cm: null,
      peso_talla_no_disponibles: true,
    }).errors,
  ).toEqual([]);
});

it.each([
  ['P-01', { ...eligible, eg_semanas: null }],
  ['P-02', { ...admission, fecha_nacimiento: '2099-01-01' }],
  ['P-03', { ...vitals, spo2: null }],
  ['P-03', { ...vitals, tas: 80, tad: 90 }],
  ['P-04', { ...gyn, contracciones_10: 9 }],
  ['P-04', { ...gyn, dilatacion: null }],
] as const)('rejects invalid capture on %s before persistence', (step, input) => {
  expect(rules.evaluate(step, input).errors.length).toBeGreaterThan(0);
});

it('edits a previous intake stage with real rules and SQLite, recalculates age and revalidates the remaining flow', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fvl-hu-edit-'));
  const path = join(dir, 'visits.sqlite');
  let connection = open(path);
  let operation = 0;
  const newId = () => `edit-op-${++operation}`;
  let visit: Visit = {
    id: 'edit-visit',
    episodeId: 'edit-episode',
    subject: 'edit-user',
    siteId: 'edit-site',
    ruleSetId: rules.ruleSetId,
    openedAt: now(),
    updatedAt: now(),
    screen: 'P-01',
    revision: 0,
    fields: {},
    eligible: null,
    completed: false,
    closed: false,
    serverVersion: null,
  };
  try {
    for (const index of [0, 4])
      for (const sql of visitMigrations[index]!.statements) connection.sqlite.exec(sql);
    for (const input of [eligible, admission, vitals]) {
      const result = await saveVisitStep(connection.repository, rules, visit, input, newId, now);
      expect(result.kind).toBe('saved');
      if (result.kind === 'saved') visit = result.visit;
    }
    expect(visit.screen).toBe('P-05');
    const edit = await saveVisitStep(
      connection.repository,
      rules,
      visit,
      { fecha_nacimiento: '1999-05-10' },
      newId,
      now,
      'P-02',
    );
    expect(edit.kind).toBe('saved');
    if (edit.kind !== 'saved') throw new Error('correction was rejected');
    visit = edit.visit;
    expect(visit).toMatchObject({
      revision: 4,
      screen: 'P-03',
      completed: false,
      fields: { fecha_nacimiento: '1999-05-10', edad_anios: 27, ...vitals },
    });
    const row = connection.sqlite
      .prepare('SELECT body FROM ap_operation ORDER BY sequence DESC LIMIT 1')
      .get() as { body: string };
    expect(JSON.parse(row.body)).toMatchObject({
      type: 'RECORD_EVENTS',
      payload: { screenId: 'P-02', fields: { fecha_nacimiento: '1999-05-10', edad_anios: 27 } },
    });
    await connection.repository.close();
    connection = open(path);
    expect(await resumeVisit(connection.repository, visit.id)).toEqual(visit);
    const invalid = await saveVisitStep(
      connection.repository,
      rules,
      visit,
      { fecha_nacimiento: '2099-01-01' },
      newId,
      now,
      'P-02',
    );
    expect(invalid.kind).toBe('invalid');
    expect(await connection.repository.get(visit.id)).toEqual(visit);
    await expect(
      saveVisitStep(connection.repository, rules, visit, {}, newId, now, 'P-04'),
    ).rejects.toThrow('VISIT_STEP_NOT_EDITABLE');
    await expect(
      saveVisitStep(
        connection.repository,
        rules,
        { ...visit, screen: 'P-09' },
        {},
        newId,
        now,
        'P-02',
      ),
    ).rejects.toThrow('VISIT_STEP_NOT_EDITABLE');
    await expect(
      saveVisitStep(
        connection.repository,
        rules,
        { ...visit, screen: 'P-06', fields: { ...visit.fields, emergencia_abierta: true } },
        {},
        newId,
        now,
        'P-02',
      ),
    ).rejects.toThrow('VISIT_STEP_NOT_EDITABLE');
    await expect(
      saveVisitStep(
        connection.repository,
        rules,
        { ...visit, completed: true },
        {},
        newId,
        now,
        'P-02',
      ),
    ).rejects.toThrow('VISIT_NOT_EDITABLE');
    for (const input of [vitals, fetal, triage, gyn]) {
      const result = await saveVisitStep(connection.repository, rules, visit, input, newId, now);
      expect(result.kind).toBe('saved');
      if (result.kind === 'saved') visit = result.visit;
    }
    expect(visit).toMatchObject({
      revision: 8,
      screen: 'P-07',
      completed: false,
      fields: { fecha_nacimiento: '1999-05-10', edad_anios: 27, ...gyn },
    });
    expect(await connection.repository.get(visit.id)).toEqual(visit);
  } finally {
    await connection.repository.close();
    rmSync(dir, { recursive: true });
  }
});

it('atomically opens the partogram once and recovers ordered and rectified takes and immutable queued snapshots', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fvl-partogram-'));
  const path = join(dir, 'visits.sqlite');
  let connection = open(path);
  let seq = 0;
  const id = () => `labor-${++seq}`;
  let visit: Visit = {
    id: 'labor-visit',
    episodeId: 'labor-episode',
    subject: 'fixture',
    siteId: 'test',
    ruleSetId: rules.ruleSetId,
    openedAt: now(),
    updatedAt: now(),
    screen: 'P-07',
    revision: 1,
    eligible: true,
    completed: true,
    closed: false,
    serverVersion: null,
    fields: {
      ...eligible,
      ...triage,
      categoria_fetal: 'I',
      clasificacion: 'Verde',
      trabajo_parto_confirmado: true,
      dilatacion: 5,
      fecha_valoracion_parto: '2026-12-03T08:00:00Z',
    },
  };
  try {
    for (const migration of visitMigrations) {
      for (const sql of migration.statements) connection.sqlite.exec(sql);
    }
    await connection.repository.save(
      visit,
      {
        schemaVersion: 1,
        opId: id(),
        visitId: visit.id,
        type: 'CREATE_VISIT',
        baseVersion: null,
        payload: {
          episodeId: visit.episodeId,
          openedAt: now(),
          screenId: 'P-07',
          fields: visit.fields,
          ruleSetId: visit.ruleSetId,
        },
      },
      0,
    );
    expect(laborDestination({ ...visit, fields: { ...visit.fields, clasificacion: 'Rojo' } })).toBe(
      'blocked',
    );
    visit = await advanceLabor(connection.repository, visit, { kind: 'review' }, id, now);
    const review = visit;
    visit = await advanceLabor(connection.repository, visit, { kind: 'continue' }, id, now);
    expect(visit.partogram?.entries[0]).toMatchObject({
      capturedAt: '2026-12-03T08:00:00Z',
      fields: { dilatacion: 5 },
    });
    await expect(
      advanceLabor(connection.repository, review, { kind: 'continue' }, id, now),
    ).rejects.toThrow('VISIT_CHANGED');
    await expect(
      advanceLabor(
        connection.repository,
        visit,
        { kind: 'take', at: '2026-12-03T09:00:00Z', fields: { borramiento: 120 } },
        id,
        now,
      ),
    ).rejects.toThrow('INVALID_EFFACEMENT');
    for (const at of ['2026-12-03T10:30:00Z', '2026-12-03T10:00:00Z']) {
      visit = await advanceLabor(
        connection.repository,
        visit,
        { kind: 'take', at, fields: { tacto: false, periodo: 'Expulsivo' } },
        id,
        now,
      );
    }
    const newest = visit.partogram!.entries.at(-1)!;
    visit = await advanceLabor(
      connection.repository,
      visit,
      { kind: 'take', entryId: newest.id, at: newest.capturedAt, fields: { borramiento: 80 } },
      id,
      now,
    );
    await connection.repository.close();
    connection = open(path);
    const restored = await resumeVisit(connection.repository, visit.id);
    expect(restored.partogram?.entries).toHaveLength(4);
    expect(currentEntries(restored.partogram!).map((take) => take.capturedAt)).toEqual([
      '2026-12-03T08:00:00Z',
      '2026-12-03T10:00:00Z',
      '2026-12-03T10:30:00Z',
    ]);
    expect(
      restored.partogram?.entries.find((take) => take.id === newest.id && take.revision === 1)
        ?.fields.periodo,
    ).toBeNull();
    const body = connection.sqlite
      .prepare('SELECT body FROM ap_operation ORDER BY sequence')
      .all() as { body: string }[];
    const operations = body.map((row) => JSON.parse(row.body) as VisitOperation);
    expect(operations.slice(2).map((op) => op.snapshot?.partogram?.entries.length)).toEqual([
      1, 2, 3, 4,
    ]);
    expect(await connection.repository.delivery()).toMatchObject([
      { state: 'pending', remaining: operations.length },
    ]);
    let connected = false;
    let ackCount = 0;
    const sync = createVisitSync(
      connection.repository,
      async (operation) => {
        expect(operation.opId).toBe(operations[ackCount]?.opId);
        expect(operation.snapshot).toEqual(operations[ackCount]?.snapshot);
        return {
          opId: operation.opId,
          visitId: operation.visitId,
          state: 'APLICADA',
          resultVersion: String(++ackCount),
        };
      },
      () => connected,
    );
    await sync();
    expect(ackCount).toBe(0);
    connected = true;
    await sync();
    expect(await connection.repository.delivery()).toMatchObject([{ state: 'sent', remaining: 0 }]);
    expect((await connection.repository.get(visit.id))?.partogram).toEqual(restored.partogram);
  } finally {
    await connection.repository.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it.each(['observation', 'latent'] as const)(
  'resumes the saved %s route between HU-17 and HU-22 and keeps its actions queued',
  async (route) => {
    const dir = mkdtempSync(join(tmpdir(), 'fvl-labor-offline-'));
    const path = join(dir, 'visits.sqlite');
    let connection = open(path);
    let sequence = 0;
    const id = () => String(++sequence);
    let visit: Visit = {
      id: 'labor-offline',
      episodeId: 'episode',
      subject: 'fixture',
      siteId: 'test',
      ruleSetId: rules.ruleSetId,
      openedAt: now(),
      updatedAt: now(),
      screen: 'P-07',
      revision: 1,
      eligible: true,
      completed: true,
      closed: false,
      serverVersion: null,
      fields: {
        ...eligible,
        ...triage,
        categoria_fetal: 'I',
        clasificacion: 'Verde',
        trabajo_parto_confirmado: route === 'latent',
        contracciones_10: 2,
        dilatacion: 4,
      },
    };
    const reopen = async () => {
      await connection.repository.close();
      connection = open(path);
      visit = (await connection.repository.get(visit.id))!;
    };
    const run = async (action: Parameters<typeof advanceLabor>[2], screen: Visit['screen']) => {
      const updated = await advanceLabor(connection.repository, visit, action, id, now);
      await reopen();
      expect(visit).toEqual(updated);
      expect(visit.screen).toBe(screen);
      expect(visit.closed).toBe(false);
    };
    try {
      for (const migration of visitMigrations) {
        for (const sql of migration.statements) connection.sqlite.exec(sql);
      }
      await connection.repository.save(
        visit,
        {
          schemaVersion: 1,
          opId: id(),
          visitId: visit.id,
          type: 'CREATE_VISIT',
          baseVersion: null,
          payload: {
            episodeId: visit.episodeId,
            openedAt: now(),
            screenId: 'P-07',
            fields: visit.fields,
            ruleSetId: visit.ruleSetId,
          },
        },
        0,
      );
      await run({ kind: 'review' }, 'P-14');
      if (route === 'observation') {
        await run({ kind: 'observation-preparation', prepared: true }, 'P-14');
        expect(visit.observationPrepared).toBe(true);
        await run({ kind: 'observation-preparation', prepared: false }, 'P-14');
        expect(visit.observationPrepared).toBe(false);
        await run({ kind: 'observation-preparation', prepared: true }, 'P-14');
        await closeVisitLocally(connection.repository, visit, { kind: 'observation' }, id, now);
        await reopen();
        expect(visit).toMatchObject({
          closed: false,
          closeConfirmation: 'pending',
          observationPrepared: false,
          fields: { desenlace: 'Observación o alta con signos de alarma' },
        });
      } else {
        await run({ kind: 'continue' }, 'P-15');
        await run({ kind: 'bishop' }, 'P-16');
        await run({ kind: 'bishop-record', score: 4, conditions: false }, 'P-16');
        expect(visit.fields).toMatchObject({ bishop: 4, condiciones_induccion: false });
        await run({ kind: 'bishop-record', score: 8, conditions: null }, 'P-16');
        await run({ kind: 'conduction' }, 'P-17');
        await run({ kind: 'conduction-record', available: false, rate: null }, 'P-17');
        expect(visit.fields.oxitocina_disponible).toBe(false);
        await run({ kind: 'conduction-record', available: true, rate: 24 }, 'P-17');
        expect(visit.fields.velocidad_oxitocina_registrada).toBe(24);
        await run({ kind: 'latent' }, 'P-15');
        await run({ kind: 'assess' }, 'P-04');
        expect(visit.fields.trabajo_parto_confirmado).toBeNull();
      }
      expect(await connection.repository.delivery()).toMatchObject([
        // El cierre se confirma con el acuse: la fila sigue abierta mientras haya pendientes.
        { state: 'pending', remaining: sequence, closed: false },
      ]);
    } finally {
      await connection.repository.close();
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
