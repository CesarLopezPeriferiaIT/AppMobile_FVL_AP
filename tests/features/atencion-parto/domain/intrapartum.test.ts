import type { ClinicalFact } from '../../../../src/features/atencion-parto/domain/clinical-fact';
import {
  currentFacts,
  latestFact,
} from '../../../../src/features/atencion-parto/domain/clinical-fact';
import {
  birthRecorded,
  expulsiveStart,
  expulsiveStatus,
  parityOf,
  proposedExpulsiveStart,
} from '../../../../src/features/atencion-parto/domain/expulsive';
import {
  persistentHypotension,
  provisionalCategory,
  reassessmentWindow,
} from '../../../../src/features/atencion-parto/domain/fetal-monitoring';
import {
  arrestOfActivePhase,
  dilationAnchor,
  laborProgress,
  progressMessage,
} from '../../../../src/features/atencion-parto/domain/labor-progress';
import type { PartogramEntry } from '../../../../src/features/atencion-parto/domain/partogram';
import {
  activeProtocol,
  activeProtocols,
  elapsedMinutes,
  type Protocol,
} from '../../../../src/features/atencion-parto/domain/protocol';
import type { Capture } from '../../../../src/features/atencion-parto/domain/visit';
import { testParameters } from '../../../support/rule-package';

const day = '2026-12-11T';
let seq = 0;
const take = (time: string, fields: Capture, id = `t${++seq}`): PartogramEntry => ({
  id,
  revision: 1,
  capturedAt: `${day}${time}:00-05:00`,
  recordedAt: `${day}${time}:00-05:00`,
  fields: { tacto: true, ...fields },
});
const at = (time: string) => `${day}${time}:00-05:00`;
const fact = (
  type: ClinicalFact['type'],
  value: Capture,
  time = '08:00',
  id: string = type,
): ClinicalFact => ({
  id,
  type,
  revision: 1,
  clinicalAt: at(time),
  recordedAt: at(time),
  value,
});

describe('HU-23 · progreso de la fase activa', () => {
  it('CA-HU-23-01: 7 cm desde las 08:00 alerta a las 11:01 y no a las 11:00', () => {
    const entries = [take('08:00', { dilatacion: 7 })];
    expect(laborProgress(entries, at('11:00'), testParameters)).toMatchObject({
      kind: 'on-time',
      maxMinutes: 180,
    });
    const late = laborProgress(entries, at('11:01'), testParameters);
    expect(late).toMatchObject({ kind: 'exceeded', dilation: 7, minutes: 181 });
    expect(progressMessage(late)).toBe(
      '7 cm por más de 3 h: considere titular oxitocina o amniotomía.',
    );
    expect(progressMessage(laborProgress(entries, at('11:00'), testParameters))).toBeNull();
  });

  it('CA-HU-23-02: 5 cm a las 06:00 y 6 cm a las 11:00 no alertan', () => {
    const entries = [take('06:00', { dilatacion: 5 }), take('11:00', { dilatacion: 6 })];
    expect(laborProgress(entries, at('11:00'), testParameters)).toMatchObject({
      kind: 'on-time',
      dilation: 6,
      minutes: 0,
    });
  });

  it('usa la primera toma del tramo final, ignora tomas sin tacto y reinicia con retroceso', () => {
    const entries = [
      take('06:00', { dilatacion: 7 }),
      take('07:00', { dilatacion: 8 }),
      take('07:30', { dilatacion: 7 }),
      take('08:00', { dilatacion: null }),
      take('08:30', { tacto: false, dilatacion: 9 }),
      take('09:00', { dilatacion: 7 }),
    ];
    expect(dilationAnchor(entries, at('10:00'))).toEqual({
      dilation: 7,
      anchorAt: at('07:30'),
      minutes: 150,
    });
    expect(dilationAnchor([], at('10:00'))).toBeNull();
  });

  it('2,5 h a 8 cm y sin aplicación fuera de 5–9 cm', () => {
    const late = laborProgress([take('08:00', { dilatacion: 8 })], at('10:31'), testParameters);
    expect(progressMessage(late)).toBe(
      '8 cm por más de 2,5 h: considere titular oxitocina o amniotomía.',
    );
    expect(laborProgress([take('08:00', { dilatacion: 4 })], at('20:00'), testParameters)).toEqual({
      kind: 'not-applicable',
      dilation: 4,
    });
    expect(laborProgress([], at('20:00'), testParameters)).toEqual({
      kind: 'not-applicable',
      dilation: null,
    });
  });
});

describe('HU-24 · detención de la fase activa', () => {
  const ruptured = (time: string, extra: Capture = {}) =>
    take(time, { dilatacion: 6, membranas: 'Rotas', ...extra });

  it('CA-HU-24-01: 6 cm, rotas y 4 h con dinámica adecuada', () => {
    const facts = [fact('dinamica_adecuada', { adecuada: true })];
    expect(
      arrestOfActivePhase([ruptured('08:00')], facts, at('11:59'), undefined, testParameters),
    ).toEqual({ kind: 'no' });
    expect(
      arrestOfActivePhase([ruptured('08:00')], facts, at('12:00'), undefined, testParameters),
    ).toEqual({
      kind: 'yes',
      branch: 'dinamica',
      minutes: 240,
    });
  });

  it('CA-HU-24-02: con oxitocina, más de 6 h es detención y 6 h exactas queda pendiente', () => {
    const entries = [ruptured('08:00', { infusion_uterotonica_activa: true })];
    expect(arrestOfActivePhase(entries, [], at('14:00'), undefined, testParameters)).toEqual({
      kind: 'pending',
      reason: 'oxitocina-6h-exactas',
    });
    expect(arrestOfActivePhase(entries, [], at('14:01'), undefined, testParameters)).toEqual({
      kind: 'yes',
      branch: 'oxitocina',
      minutes: 361,
    });
    expect(arrestOfActivePhase(entries, [], at('13:59'), undefined, testParameters)).toEqual({
      kind: 'no',
    });
  });

  it('CA-HU-24-03: 5 cm sin cambio por 5 h no es detención', () => {
    expect(
      arrestOfActivePhase(
        [take('08:00', { dilatacion: 5, membranas: 'Rotas' })],
        [],
        at('13:00'),
        undefined,
        testParameters,
      ),
    ).toEqual({ kind: 'no' });
  });

  it('membranas íntegras o desconocidas y falta de dinámica', () => {
    expect(
      arrestOfActivePhase(
        [take('08:00', { dilatacion: 7, membranas: 'Íntegras' })],
        [],
        at('20:00'),
        undefined,
        testParameters,
      ),
    ).toEqual({ kind: 'no' });
    expect(
      arrestOfActivePhase(
        [take('08:00', { dilatacion: 7 })],
        [],
        at('20:00'),
        undefined,
        testParameters,
      ),
    ).toEqual({
      kind: 'insufficient-data',
    });
    expect(
      arrestOfActivePhase(
        [take('08:00', { dilatacion: 7 })],
        [],
        at('20:00'),
        'Rotas',
        testParameters,
      ),
    ).toEqual({ kind: 'insufficient-data' });
    expect(
      arrestOfActivePhase(
        [ruptured('08:00')],
        [fact('dinamica_adecuada', { adecuada: false })],
        at('20:00'),
        undefined,
        testParameters,
      ),
    ).toEqual({ kind: 'no' });
    expect(
      arrestOfActivePhase(
        [take('08:00', { dilatacion: 10, membranas: 'Rotas' })],
        [],
        at('20:00'),
        undefined,
        testParameters,
      ),
    ).toEqual({ kind: 'no' });
    expect(arrestOfActivePhase([], [], at('20:00'), undefined, testParameters)).toEqual({
      kind: 'no',
    });
  });
});

describe('HU-25 · expulsivo y nacimiento', () => {
  const tenAt10 = [
    take('09:00', { dilatacion: 9 }),
    take('10:00', { dilatacion: 10 }),
    take('10:30', { dilatacion: 10 }),
  ];

  it('CA-HU-25-01 y 02: nulípara excede a las 13:01; multípara a las 12:01', () => {
    expect(expulsiveStatus(tenAt10, [], { partos: 0 }, at('13:00'), testParameters)).toMatchObject({
      kind: 'on-time',
      limitMinutes: 180,
    });
    expect(expulsiveStatus(tenAt10, [], { partos: 0 }, at('13:01'), testParameters)).toMatchObject({
      kind: 'exceeded',
      parity: 'Nulípara',
    });
    expect(expulsiveStatus(tenAt10, [], { partos: 2 }, at('12:00'), testParameters)).toMatchObject({
      kind: 'on-time',
      limitMinutes: 120,
    });
    expect(expulsiveStatus(tenAt10, [], { partos: 2 }, at('12:01'), testParameters)).toMatchObject({
      kind: 'exceeded',
      parity: 'Multípara',
    });
  });

  it('propone el inicio con la primera toma de 10 cm y respeta el registrado', () => {
    expect(proposedExpulsiveStart(tenAt10)).toBe(at('10:00'));
    const facts = [fact('inicio_expulsivo', { hora: at('10:15') })];
    expect(expulsiveStart(tenAt10, facts)).toBe(at('10:15'));
    expect(expulsiveStatus([], [], { partos: 0 }, at('13:00'), testParameters)).toEqual({
      kind: 'no-start',
    });
    expect(expulsiveStatus(tenAt10, [], {}, at('10:30'), testParameters)).toEqual({
      kind: 'no-parity',
      startAt: at('10:00'),
      minutes: 30,
    });
  });

  it('paridad desde P o desde la paridad derivada', () => {
    expect(parityOf({ partos: 0 })).toBe('Nulípara');
    expect(parityOf({ partos: 1 })).toBe('Multípara');
    expect(parityOf({ paridad: 'Multípara' })).toBe('Multípara');
    expect(parityOf({ partos: -1 })).toBeNull();
  });

  it('el nacimiento solo cuenta con parto logrado y hora', () => {
    expect(birthRecorded([fact('nacimiento', { logrado: true, hora: at('11:00') })])).toBe(
      at('11:00'),
    );
    expect(birthRecorded([fact('nacimiento', { logrado: false, hora: null })])).toBeNull();
    expect(birthRecorded(undefined)).toBeNull();
  });
});

describe('HU-26 y HU-27 · monitoría y reanimación', () => {
  const trace = (fields: Capture) => provisionalCategory([take('08:00', fields)]);

  it('categoría provisional según el flujograma', () => {
    expect(
      trace({ fcf: 140, variabilidad: 'Normal', desaceleraciones: 'Tempranas' }),
    ).toMatchObject({ category: 'I' });
    expect(trace({ fcf: 170, variabilidad: 'Normal', desaceleraciones: 'Ninguna' })).toMatchObject({
      category: 'II',
    });
    expect(trace({ fcf: 140, variabilidad: 'Normal', desaceleraciones: 'Tardías' })).toMatchObject({
      category: 'II',
    });
    expect(trace({ fcf: 140, variabilidad: 'Ausente', desaceleraciones: 'Tardías' })).toMatchObject(
      { category: 'III' },
    );
    expect(trace({ fcf: 100, variabilidad: 'Ausente', desaceleraciones: 'Ninguna' })).toMatchObject(
      { category: 'III' },
    );
    expect(trace({ fcf: 140, variabilidad: 'Ausente', desaceleraciones: 'Ninguna' })).toMatchObject(
      { category: 'II' },
    );
    expect(trace({ fcf: 140, desaceleraciones: 'Ninguna' })).toEqual({ kind: 'insufficient-data' });
  });

  it('usa la toma más reciente con datos completos', () => {
    const entries = [
      take('08:00', { fcf: 140, variabilidad: 'Normal', desaceleraciones: 'Ninguna' }),
      take('09:00', { fcf: 150 }),
    ];
    expect(provisionalCategory(entries)).toEqual({
      kind: 'category',
      category: 'I',
      entryAt: at('08:00'),
    });
  });

  it('CA-HU-27-01: ventana de reevaluación 10:15 a 10:30', () => {
    expect(reassessmentWindow(at('10:00'), at('10:14'), testParameters)).toBe('before');
    expect(reassessmentWindow(at('10:00'), at('10:15'), testParameters)).toBe('open');
    expect(reassessmentWindow(at('10:00'), at('10:30'), testParameters)).toBe('open');
    expect(reassessmentWindow(at('10:00'), at('10:31'), testParameters)).toBe('overdue');
  });

  it('CA-HU-27-03 propuesta: dos TAS seguidas menores de 100 desde el inicio', () => {
    expect(
      persistentHypotension([take('09:50', { tas: 95 }), take('10:05', { tas: 95 })], at('10:00')),
    ).toBe(false);
    expect(
      persistentHypotension([take('10:05', { tas: 95 }), take('10:10', { tas: 95 })], at('10:00')),
    ).toBe(true);
    expect(
      persistentHypotension(
        [take('10:05', { tas: 95 }), take('10:10', { tas: 110 }), take('10:15', { tas: 95 })],
        at('10:00'),
      ),
    ).toBe(false);
  });
});

describe('hechos y protocolos', () => {
  it('vigencia por revisión y orden clínico', () => {
    const facts: ClinicalFact[] = [
      fact('analgesia', { tipo: 'Epidural' }, '09:00', 'a'),
      { ...fact('analgesia', { tipo: 'Otra' }, '09:00', 'a'), revision: 2 },
      fact('amniotomia', { realizada: true }, '08:00', 'b'),
    ];
    expect(currentFacts(facts).map((f) => [f.id, f.revision])).toEqual([
      ['b', 1],
      ['a', 2],
    ]);
    expect(latestFact(facts, 'analgesia')?.value).toEqual({ tipo: 'Otra' });
    expect(latestFact(facts, 'nacimiento')).toBeNull();
  });

  it('protocolos activos y minutos transcurridos', () => {
    const protocols: Protocol[] = [
      { id: 'p2', type: 'prolapso', startedAt: at('09:00'), endedAt: null, endReason: null },
      {
        id: 'p1',
        type: 'reanimacion_fetal',
        startedAt: at('08:00'),
        endedAt: null,
        endReason: null,
      },
      {
        id: 'p0',
        type: 'reanimacion_fetal',
        startedAt: at('07:00'),
        endedAt: at('07:20'),
        endReason: 'fallo_no',
      },
    ];
    expect(activeProtocols(protocols).map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(activeProtocol(protocols, 'reanimacion_fetal')?.id).toBe('p1');
    expect(activeProtocol(undefined, 'prolapso')).toBeNull();
    expect(elapsedMinutes(at('08:00'), at('08:59'))).toBe(59);
  });
});
