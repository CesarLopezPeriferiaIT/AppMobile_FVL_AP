import type { ClinicalFact } from '../../../../src/features/atencion-parto/domain/clinical-fact';
import {
  parseClinicalParameters,
  rowFor,
} from '../../../../src/features/atencion-parto/domain/clinical-parameters';
import {
  chosenCategory,
  contraceptionCategories,
} from '../../../../src/features/atencion-parto/domain/contraception';
import {
  msg33,
  suggestedControls,
  validateDischarge,
} from '../../../../src/features/atencion-parto/domain/discharge';
import { laborProgress } from '../../../../src/features/atencion-parto/domain/labor-progress';
import {
  postpartumSchedule,
  softToneAlert,
  validatePostpartumControl,
} from '../../../../src/features/atencion-parto/domain/postpartum';
import { testParameters, testRulePayload } from '../../../support/rule-package';

const t = (time: string, day = '11') => `2026-12-${day}T${time}:00-05:00`;
const control = (time: string, id: string): ClinicalFact => ({
  id,
  type: 'control_posparto',
  revision: 1,
  clinicalAt: t(time),
  recordedAt: t(time),
  value: { tono: 'Contraído' },
});
const raw = () =>
  JSON.parse(JSON.stringify((testRulePayload as unknown as { parametros: unknown }).parametros));

describe('HU-34 · parámetros versionados', () => {
  it('la sección `parametros` del paquete publicado valida como AP-param-1.0.0', () => {
    expect(parseClinicalParameters(raw())).toEqual(testParameters);
    expect(testParameters.version).toBe('AP-param-1.0.0');
  });

  it('rechaza esquema, versión, rangos y celdas inválidos', () => {
    // JSON del paquete mutado a propósito para probar cada rechazo de esquema y rangos.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const cases: [(p: Record<string, any>) => void, string][] = [
      [(p) => (p.schema = 'otro'), 'schema'],
      [(p) => (p.version = 'AP-param-2.0.0'), 'version'],
      [(p) => (p.progreso_max_min_por_cm['7'] = 0), 'progreso.7'],
      [(p) => delete p.detencion_min.dinamica, 'detencion.dinamica'],
      [(p) => (p.reevaluacion_ventana_min = [30, 15]), 'reevaluacion'],
      [(p) => (p.egreso_controles_dias.primer = [10, 7]), 'egreso.primer'],
      [(p) => (p.anticoncepcion.diu_min[0].categoria = 5), 'diu.categoria'],
      [
        (p) => (p.anticoncepcion.sin_lactancia_dias[1].valores.orales_combinados.con_tev = 'x'),
        'sin_lactancia',
      ],
      [(p) => (p.anticoncepcion.con_lactancia_dias = []), 'con_lactancia'],
      [(p) => (p.anticoncepcion.sin_lactancia_dias[1].desde = 50), 'sin_lactancia[1]'],
    ];
    for (const [mutate, at] of cases) {
      const p = raw();
      mutate(p);
      expect(() => parseClinicalParameters(p)).toThrow(`AP_PARAMETERS_INVALID:${at}`);
    }
    expect(() => parseClinicalParameters(null)).toThrow('AP_PARAMETERS_INVALID:schema');
  });

  it('una versión publicada cambia el umbral sin cambiar la app', () => {
    const p = raw();
    p.version = 'AP-param-1.1.0';
    p.progreso_max_min_por_cm['7'] = 120;
    const published = parseClinicalParameters(p);
    const entries = [
      {
        id: 'e',
        revision: 1,
        capturedAt: t('08:00'),
        recordedAt: t('08:00'),
        fields: { dilatacion: 7 },
      },
    ];
    expect(laborProgress(entries, t('10:01'), testParameters)).toMatchObject({ kind: 'on-time' });
    expect(laborProgress(entries, t('10:01'), published)).toMatchObject({
      kind: 'exceeded',
      maxMinutes: 120,
    });
  });

  it('las filas usan bordes exclusivos salvo que se indique lo contrario', () => {
    const table = testParameters.iudMinutes;
    expect(rowFor(table, 9)?.valor).toBe(2);
    expect(rowFor(table, 10)?.valor).toBe(2);
    expect(rowFor(table, 40320)).toBeNull();
    expect(rowFor(table, 40321)?.valor).toBe(1);
  });
});

describe('HU-29 y HU-30 · posparto inmediato', () => {
  it('CA-HU-30-01: nacimiento 10:00 → controles cada 15 min hasta las 12:00', () => {
    const schedule = postpartumSchedule(t('10:00'), [], t('10:05'), testParameters);
    expect(schedule.slots).toHaveLength(8);
    expect(schedule.slots[0]).toBe(new Date(t('10:15')).toISOString());
    expect(schedule.slots.at(-1)).toBe(new Date(t('12:00')).toISOString());
    expect(schedule.nextAt).toBe(new Date(t('10:15')).toISOString());
  });

  it('el próximo control sigue al último y termina con la ventana', () => {
    const after = postpartumSchedule(
      t('10:00'),
      [control('10:20', 'a')],
      t('10:25'),
      testParameters,
    );
    expect(after).toMatchObject({
      nextAt: new Date(t('10:35')).toISOString(),
      controls: 1,
      completed: false,
    });
    expect(
      postpartumSchedule(t('10:00'), [control('11:50', 'b')], t('11:55'), testParameters).nextAt,
    ).toBeNull();
    expect(postpartumSchedule(t('10:00'), [], t('12:01'), testParameters)).toMatchObject({
      completed: true,
      nextAt: null,
    });
  });

  it('CA-HU-30-02 y 03: tono obligatorio, MSG-05 y propuesta MSG-30', () => {
    expect(validatePostpartumControl({})).toBe('MSG-01');
    expect(validatePostpartumControl({ tono: 'Blando', tas: 85, tad: 90 })).toBe('MSG-05');
    expect(validatePostpartumControl({ tono: 'Contraído', tas: 120, tad: 80 })).toBeNull();
    expect(softToneAlert({ tono: 'Blando' })).toBe(true);
    expect(softToneAlert({ tono: 'Contraído', sangrado_aumentado: true })).toBe(true);
    expect(softToneAlert({ tono: 'Contraído', sangrado_aumentado: false })).toBe(false);
  });
});

describe('HU-31 · anticoncepción postevento', () => {
  const base = { birthAt: t('10:00'), placentaAt: t('10:05') };

  it('CA-HU-31-01: sepsis Sí → DIU en categoría 4 sin pedir más datos', () => {
    expect(contraceptionCategories({ ...base, sepsis: true }, t('10:10'), testParameters)).toEqual({
      kind: 'sepsis',
      iud: 4,
    });
    expect(contraceptionCategories({ ...base }, t('10:10'), testParameters)).toEqual({
      kind: 'needs-sepsis',
    });
  });

  it('CA-HU-31-02: DIU a 5 minutos del alumbramiento → categoría 2', () => {
    expect(
      contraceptionCategories({ ...base, sepsis: false }, t('10:10'), testParameters),
    ).toMatchObject({
      iud: 2,
      iudMinutes: 5,
    });
    expect(
      contraceptionCategories(
        { ...base, sepsis: false, placentaAt: null },
        t('10:10'),
        testParameters,
      ),
    ).toMatchObject({ iud: 'pendiente' });
  });

  it('CA-HU-31-03: sin lactancia, menos de 21 días y TEV → orales combinados en 4', () => {
    const result = contraceptionCategories(
      { ...base, sepsis: false, lactancia: 'Sin lactancia', tev: true },
      t('10:00', '20'),
      testParameters,
    );
    expect(result).toMatchObject({
      days: 9,
      hormonal: { orales_combinados: 4, implante: 1, medroxiprogesterona: 2 },
    });
  });

  it('bordes exactos y celdas no especificadas quedan pendientes; faltantes se piden', () => {
    const at = (day: number) =>
      new Date(Date.parse(base.birthAt) + day * 86_400_000 + 3_600_000).toISOString();
    const sin = (day: number, tev?: boolean) =>
      contraceptionCategories(
        { ...base, sepsis: false, lactancia: 'Sin lactancia', tev },
        at(day),
        testParameters,
      );
    expect(sin(21, true)).toMatchObject({ hormonal: { orales_combinados: 'pendiente' } });
    expect(sin(22, true)).toMatchObject({
      hormonal: { orales_combinados: 3, medroxiprogesterona: 2 },
    });
    expect(sin(22)).toMatchObject({ hormonal: { orales_combinados: 'necesita-tev', implante: 1 } });
    expect(sin(43, true)).toMatchObject({ hormonal: { orales_combinados: 1 } });
    const con = contraceptionCategories(
      { ...base, sepsis: false, lactancia: 'Con lactancia', tev: true },
      at(25),
      testParameters,
    );
    expect(con).toMatchObject({
      hormonal: { medroxiprogesterona: 'pendiente', orales_combinados: 4 },
    });
    expect(
      contraceptionCategories({ ...base, sepsis: false }, at(5), testParameters),
    ).toMatchObject({
      hormonal: 'necesita-lactancia',
    });
  });

  it('CA-HU-31-04: categoría del método elegido', () => {
    const result = contraceptionCategories(
      { ...base, sepsis: false, lactancia: 'Sin lactancia', tev: true },
      t('10:00', '20'),
      testParameters,
    );
    expect(chosenCategory(result, 'Anticonceptivos orales combinados')).toBe(4);
    expect(chosenCategory(result, 'DIU cobre')).toBe(2);
    expect(chosenCategory(result, 'Ninguno')).toBeNull();
    expect(chosenCategory({ kind: 'sepsis', iud: 4 }, 'DIU levonorgestrel')).toBe(4);
    expect(chosenCategory({ kind: 'sepsis', iud: 4 }, 'Implante')).toBeNull();
    expect(chosenCategory({ kind: 'needs-sepsis' }, 'Implante')).toBeNull();
  });
});

describe('HU-32 · egreso', () => {
  it('CA-HU-32-01: parto el 2026-11-24 → 2026-12-01 a 2026-12-04 y 2026-12-15', () => {
    expect(suggestedControls('2026-11-24T22:30:00-05:00', testParameters)).toEqual({
      firstFrom: '2026-12-01',
      firstTo: '2026-12-04',
      second: '2026-12-15',
    });
  });

  it('CA-HU-32-02: remisión exige destino (≤200 caracteres)', () => {
    expect(validateDischarge({})).toBe('outcome');
    expect(validateDischarge({ outcome: 'Remisión', destination: '  ' })).toBe('destination');
    expect(validateDischarge({ outcome: 'Remisión', destination: 'x'.repeat(201) })).toBe(
      'destination-too-long',
    );
    expect(validateDischarge({ outcome: 'Remisión', destination: 'HUV · sangrado' })).toBeNull();
    expect(validateDischarge({ outcome: 'Se desconoce' })).toBeNull();
    expect(msg33('Remisión')).toBe('¿Cerrar la visita con desenlace Remisión?');
  });
});
