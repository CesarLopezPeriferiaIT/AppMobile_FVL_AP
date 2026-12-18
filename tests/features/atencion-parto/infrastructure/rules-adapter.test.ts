import {
  activateRulePackage,
  alertRecordsOf,
  createRulesAdapter,
  EVALUATOR_VERSION,
  formDefinitionsFor,
  hasActiveRulePackage,
  isFieldRequired,
  isFieldVisible,
  isRulePackageRegistered,
  registerRulePackage,
  resetRegisteredRulePackages,
  RULES_NOT_DOWNLOADED,
} from '../../../../src/features/atencion-parto/infrastructure/rules-adapter';
import {
  TEST_RULE_SET_ID,
  testRulePayload,
  installTestRulePackage,
} from '../../../support/rule-package';

const rules = createRulesAdapter('AP-base-1.3.0', () => '2026-12-03T12:00:00Z');
const eligible = {
  eg_semanas: 38,
  eg_dias: 2,
  embarazo_gemelar: false,
  cesarea_previa: false,
  presentacion: 'Cefálica',
};
it.each([
  [38, 2, true],
  [37, 0, true],
  [36, 6, false],
])('preserves motor eligibility at %i+%i', (eg_semanas, eg_dias, expected) => {
  expect(rules.evaluate('P-01', { ...eligible, eg_semanas, eg_dias }).eligible).toBe(expected);
});
it.each(['Podálica', 'Transversa'])('does not admit a %s presentation on P-01', (presentacion) => {
  const result = rules.evaluate('P-01', { ...eligible, presentacion });
  expect(result).toMatchObject({ eligible: false, complete: true, nextScreen: 'P-01' });
  expect(result.provenance?.ruleIds).toContain('AP-007');
});
it('does not turn a new P-01 intake into an emergency admission', () => {
  const eligibleEmergency = rules.evaluate('P-01', { ...eligible, emergency_entry: true });
  expect(eligibleEmergency).toMatchObject({ eligible: true, complete: false, nextScreen: 'P-02' });
  expect(eligibleEmergency.derivedFields?.emergencia_abierta).toBeUndefined();

  const ineligibleEmergency = rules.evaluate('P-01', {
    ...eligible,
    eg_semanas: 30,
    emergency_entry: true,
  });
  expect(ineligibleEmergency).toMatchObject({
    eligible: false,
    complete: true,
    nextScreen: 'P-01',
  });
  expect(ineligibleEmergency.derivedFields?.emergencia_abierta).toBeUndefined();
});
it('preserves validation and the exact version of the existing motor', () => {
  expect(rules.evaluate('P-01', {}).errors.length).toBeGreaterThan(0);
  // Un ruleSetId sin paquete registrado (visitas previas) se evalúa con el vigente descargado de la BD.
  expect(
    createRulesAdapter('other-version', () => '2026-12-03T12:00:00Z').evaluate('P-01', eligible)
      .eligible,
  ).toBe(true);
  const result = rules.evaluate('P-01', eligible);
  expect(result.provenance?.ruleIds).toContain('AP-006');
  expect(rules.evaluate('P-01', { ...eligible, cesarea_previa: true }).complete).toBe(true);
});
it('validates ordinary gynecological capture with the motor', () => {
  expect(
    rules.evaluate('P-04', { contracciones_10: 3, duracion_contracciones: 40, dilatacion: 4 })
      .errors,
  ).toEqual([]);
  expect(rules.evaluate('P-04', { contracciones_10: 3 }).errors.length).toBeGreaterThan(0);
});

it('keeps emergency screening after the ordinary admission flow', () => {
  const result = rules.evaluate('P-01', { ...eligible, emergency_entry: true });
  expect(result).toMatchObject({ nextScreen: 'P-02', complete: false, eligible: true });
  expect(result.derivedFields?.emergencia_abierta).toBeUndefined();
});

it('keeps both emergency alerts and blocks the unresolved double-positive transition', () => {
  const result = rules.evaluate('P-06', { sangrado_tamizaje: true, prolapso_tamizaje: true });
  expect(result.nextScreen).toBe('P-06');
  expect(result.complete).toBe(false);
  expect(result.alerts.join(' ')).toMatch(/hemorragia/i);
  expect(result.alerts.join(' ')).toMatch(/prolapso/i);
});

it('keeps a bleeding-positive result in P-06 while V-12 is unresolved', () => {
  const result = rules.evaluate('P-06', { sangrado_tamizaje: true });
  expect(result).toMatchObject({ nextScreen: 'P-06', complete: false, errors: [] });
  expect(result.alerts.join(' ')).toMatch(/umbral gestacional.*pendiente/i);
  expect(result.alerts.join(' ')).not.toMatch(/Se abre el protocolo de hemorragia anteparto/i);
  expect(isFieldRequired('prolapso_tamizaje', 'P-06', { sangrado_tamizaje: true })).toBe(false);
});

it('allows a single prolapse positive and returns to triage when it is discarded under v3', () => {
  const screening = rules.evaluate('P-06', { prolapso_tamizaje: true });
  expect(screening).toMatchObject({ nextScreen: 'P-22', complete: false, errors: [] });
  expect(screening.alerts.join(' ')).toContain(
    'Posible prolapso de cordón: se abre el protocolo. Confirme por tacto vaginal.',
  );
  expect(isFieldRequired('sangrado_tamizaje', 'P-06', { prolapso_tamizaje: true })).toBe(false);

  const discarded = rules.evaluate('P-22', { prolapso_confirmado: false });
  expect(discarded).toMatchObject({ nextScreen: 'P-06', complete: false, errors: [] });
  expect(discarded.derivedFields?.prolapso_tamizaje).toBe(false);
});

it('requires both emergency responses only when there is no positive answer', () => {
  const result = rules.evaluate('P-06', { sangrado_tamizaje: false });
  expect(result.errors.join(' ')).toContain('Complete este campo para continuar.');
  expect(isFieldRequired('prolapso_tamizaje', 'P-06', { sangrado_tamizaje: false })).toBe(true);
});

it('routes through fetal wellbeing and emergency triage before ordinary gynecological assessment', () => {
  expect(
    rules.evaluate('P-03', {
      tas: 120,
      tad: 80,
      fc_materna: 80,
      fr: 18,
      temperatura: 37,
      spo2: 98,
      peso_kg: 70,
      talla_cm: 160,
    }).nextScreen,
  ).toBe('P-05');
  expect(
    rules.evaluate('P-05', {
      fcf: 140,
      variabilidad: 'Normal',
      aceleraciones: 'Presentes',
      desaceleraciones: 'Ninguna',
      categoria_fetal: 'I',
    }).nextScreen,
  ).toBe('P-06');
  expect(
    rules.evaluate('P-06', {
      sangrado_tamizaje: false,
      prolapso_tamizaje: false,
    }).nextScreen,
  ).toBe('P-04');
  expect(
    rules.evaluate('P-04', {
      contracciones_10: 3,
      duracion_contracciones: 40,
      dilatacion: 4,
    }),
  ).toMatchObject({ nextScreen: 'P-07', complete: false });
});

it('presents an existing classification and its conduct without enabling P-14', () => {
  const result = rules.evaluate('P-07', {
    criterio_remision: false,
    categoria_fetal: 'I',
    sangrado_tamizaje: false,
    prolapso_tamizaje: false,
    spo2: 98,
    sin_pulsioximetro: false,
    tas: 120,
    tad: 80,
    fc_materna: 80,
    fr: 18,
    temperatura: 37,
    dilatacion: 4,
  });
  expect(result).toMatchObject({
    nextScreen: 'P-07',
    complete: true,
    derivedFields: { clasificacion: 'Verde' },
  });
  expect(result.guidance).toContain('Continuar en nivel I según Variables clínicas.');

  const unresolved = rules.evaluate('P-07', {
    criterio_remision: false,
    sangrado_tamizaje: false,
    prolapso_tamizaje: false,
  });
  expect(unresolved.complete).toBe(false);
  expect(unresolved.derivedFields?.clasificacion).toBeNull();
});

it('maps the P-09 placental precaution to the approved MSG-11 text', () => {
  const result = rules.evaluate('P-09', { ecografia_placenta: 'Placenta previa' });
  expect(result.alerts).toContain(
    'No realice tacto vaginal ni espéculo antes de ubicar la placenta por ecografía abdominal. En abruptio, el equipo tratante puede considerar el tacto.',
  );
});

it('requires the fetal category selected by the professional under Variables v3', () => {
  const result = rules.evaluate('P-05', {
    fcf: 145,
    variabilidad: 'Normal',
    aceleraciones: 'Presentes',
    desaceleraciones: 'Ninguna',
  });
  expect(result.errors.join(' ')).toContain('Categoría del trazado');
  expect(result.nextScreen).toBe('P-05');
  expect(result.derivedFields?.categoria_fetal).toBeUndefined();
});
it.each(['I', 'II', 'III', 'Sin monitoría (solo auscultación)'])(
  'accepts manual category %s without calculating it from FCF',
  (categoria_fetal) => {
    const result = rules.evaluate('P-05', { fcf: 145, categoria_fetal });
    expect(result.errors).toEqual([]);
    expect(result.nextScreen).toBe('P-06');
    expect(result.derivedFields?.categoria_fetal).toBeUndefined();
  },
);

it('accepts an independent unavailable weight or height flag without calculating BMI', () => {
  const shared = {
    tas: 120,
    tad: 80,
    fc_materna: 80,
    fr: 18,
    temperatura: 37,
    spo2: 98,
    peso_kg: 70,
    talla_cm: 160,
  };
  expect(
    rules.evaluate('P-03', { ...shared, peso_no_disponible: true, peso_kg: null }).errors,
  ).toEqual([]);
  expect(
    rules.evaluate('P-03', { ...shared, talla_no_disponible: true, talla_cm: null }).errors,
  ).toEqual([]);
  expect(
    rules.evaluate('P-03', { ...shared, talla_no_disponible: true, talla_cm: null }).derivedFields
      ?.imc,
  ).toBeUndefined();
});

it('rejects future admission time and fractional dilation; permits optional membranes and whole-number effacement', () => {
  expect(
    rules
      .evaluate('P-02', {
        fecha_nacimiento: '2000-05-10',
        fecha_ingreso: '2026-12-03T13:00:00Z',
        gestaciones: 1,
        partos: 0,
        cesareas: 0,
        abortos: 0,
      })
      .errors.join(' '),
  ).toMatch(/hora de ingreso/i);
  expect(
    rules.evaluate('P-04', {
      contracciones_10: 3,
      duracion_contracciones: 40,
      dilatacion: 4.5,
      borramiento: 35,
    }).errors.length,
  ).toBeGreaterThan(0);
  expect(
    rules.evaluate('P-04', {
      contracciones_10: 3,
      duracion_contracciones: 40,
      dilatacion: 4,
      borramiento: 35,
    }).errors,
  ).toEqual([]);
});

it('routes bleeding to P-09 only for the eligible AP admission scope approved in the functional disposition', () => {
  const result = rules.evaluate('P-06', {
    ...eligible,
    elegibilidad: 'Elegible',
    sangrado_tamizaje: true,
    prolapso_tamizaje: false,
  });
  expect(result).toMatchObject({ errors: [], nextScreen: 'P-09', complete: false });
  expect(result.derivedFields).toMatchObject({
    emergencia_abierta: true,
    dilatacion_no_evaluada_por_sangrado: true,
  });
  expect(
    rules.evaluate('P-06', {
      ...eligible,
      eg_semanas: 36,
      elegibilidad: 'Elegible',
      sangrado_tamizaje: true,
      prolapso_tamizaje: false,
    }).nextScreen,
  ).toBe('P-06');
});

describe('paquetes publicados por ruleSetId', () => {
  afterEach(() => {
    resetRegisteredRulePackages();
    installTestRulePackage();
  });

  const withThreshold = (dias: number) => {
    const payload = JSON.parse(JSON.stringify(testRulePayload)) as {
      reglas: { id: string; condicion: { all: { variable: string; valor: unknown }[] } }[];
    };
    const rule = payload.reglas.find((item) => item.id === 'AP-006')!;
    rule.condicion.all.find((item) => item.variable === 'eg_dias_total')!.valor = dias;
    return payload as unknown as Record<string, unknown>;
  };

  it('evalúa cada visita con su paquete y deja intacto el vigente', () => {
    registerRulePackage('pkg-280', withThreshold(280));
    registerRulePackage('pkg-280', withThreshold(1));
    expect(isRulePackageRegistered('pkg-280')).toBe(true);
    const published = createRulesAdapter('pkg-280', () => '2026-12-03T12:00:00Z');
    expect(published.ruleSetId).toBe('pkg-280');
    // Con el umbral publicado en 280 días, 38+2 ya no cumple la regla de elegibilidad.
    expect(published.evaluate('P-01', eligible).eligible).not.toBe(true);
    expect(published.evaluate('P-01', { ...eligible, eg_semanas: 40 }).eligible).toBe(true);
    expect(rules.evaluate('P-01', eligible).eligible).toBe(true);
    expect(formDefinitionsFor('pkg-280').version).toBe(testRulePayload.version);
    expect(formDefinitionsFor()).toBe(formDefinitionsFor(TEST_RULE_SET_ID));
    expect(isFieldVisible('eg_semanas', {}, 'pkg-280')).toBe(true);
    expect(isFieldRequired('eg_semanas', 'P-01', {}, 'pkg-280')).toBe(true);
    resetRegisteredRulePackages();
    expect(isRulePackageRegistered('pkg-280')).toBe(false);
  });

  it('sin un paquete descargado de la BD bloquea la evaluación: la app no trae reglas', () => {
    resetRegisteredRulePackages();
    expect(hasActiveRulePackage()).toBe(false);
    expect(() => formDefinitionsFor()).toThrow(RULES_NOT_DOWNLOADED);
    expect(() => formDefinitionsFor('visita-previa')).toThrow(RULES_NOT_DOWNLOADED);
    expect(() => createRulesAdapter('visita-previa', () => '2026-12-03T12:00:00Z')).toThrow(
      RULES_NOT_DOWNLOADED,
    );
    expect(() => isFieldVisible('eg_semanas', {})).toThrow(RULES_NOT_DOWNLOADED);
    expect(() => isFieldRequired('eg_semanas', 'P-01', {})).toThrow(RULES_NOT_DOWNLOADED);
    expect(() => activateRulePackage('sin-registrar')).toThrow(RULES_NOT_DOWNLOADED);
  });

  it('usa el paquete activado como vigente para los ruleSetId que no están en el equipo', () => {
    registerRulePackage('pkg-280', withThreshold(280));
    activateRulePackage('pkg-280');
    expect(hasActiveRulePackage()).toBe(true);
    const previous = createRulesAdapter('visita-previa', () => '2026-12-03T12:00:00Z');
    expect(previous.evaluate('P-01', eligible).eligible).not.toBe(true);
    expect(formDefinitionsFor('visita-previa')).toBe(formDefinitionsFor('pkg-280'));
  });

  it('expone la versión del evaluador para validar compatibilidad', () => {
    expect(EVALUATOR_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('alert records sent to the server (persistencia HU-06 a HU-11)', () => {
  it('keeps the motor code and level, and names uncoded alerts after the rule', () => {
    expect(
      alertRecordsOf(
        [
          { codigo: 'MSG-12', nivel: 'informativa' },
          { nivel: 'urgente' },
          { codigo: 'MSG-12', nivel: 'informativa' },
          { codigo: '', nivel: '' },
        ],
        ['AP-020'],
      ),
    ).toEqual([
      { code: 'MSG-12', level: 'informativa' },
      { code: 'AP-020-A2', level: 'urgente' },
      { code: 'AP-020-A4', level: 'informativa' },
    ]);
    expect(alertRecordsOf([{ nivel: 'alta' }], [])).toEqual([{ code: 'AP-A1', level: 'alta' }]);
  });

  it('returns the coded alerts of P-09 and of a red classification', () => {
    const bleeding = rules.evaluate('P-09', {
      ecografia_placenta: 'Placenta previa',
      rh_materno: 'Negativo',
    });
    expect(bleeding.alertRecords).toEqual(
      expect.arrayContaining([
        { code: 'MSG-11', level: 'alta' },
        { code: 'MSG-12', level: 'informativa' },
      ]),
    );
    const red = rules.evaluate('P-07', {
      criterio_remision: true,
      categoria_fetal: 'I',
      sangrado_tamizaje: false,
      prolapso_tamizaje: false,
      dilatacion: 4,
    });
    expect(red.derivedFields?.clasificacion).toBe('Rojo');
    expect(red.alertRecords).toEqual([
      { code: expect.stringMatching(/^AP-01[67]-A1$/), level: 'alta' },
    ]);
    expect(red.guidance).toContain('Remitir a nivel II o superior y llamar a Hospital Padrino.');
  });
});
