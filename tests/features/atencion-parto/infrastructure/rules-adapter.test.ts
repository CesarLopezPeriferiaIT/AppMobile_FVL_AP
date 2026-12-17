import {
  INTAKE_FLOW,
  isIntakeScreen,
} from '../../../../src/features/atencion-parto/domain/intake-flow';
import {
  createRulesAdapter,
  EVALUATOR_VERSION,
  formDefinitions,
  formDefinitionsFor,
  isFieldRequired,
  isFieldVisible,
  isRulePackageRegistered,
  registerRulePackage,
  resetRegisteredRulePackages,
} from '../../../../src/features/atencion-parto/infrastructure/rules-adapter';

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
  // Un ruleSetId sin paquete registrado (visitas previas) se evalúa con el JSON empaquetado.
  expect(
    createRulesAdapter('other-version', () => '2026-12-03T12:00:00Z').evaluate('P-01', eligible)
      .eligible,
  ).toBe(true);
  const result = rules.evaluate('P-01', eligible);
  expect(result.provenance?.ruleIds).toContain('AP-006');
  expect(rules.evaluate('P-01', { ...eligible, cesarea_previa: true }).complete).toBe(true);
});
it('keeps emergency screening after the ordinary admission flow', () => {
  const result = rules.evaluate('P-01', { ...eligible, emergency_entry: true });
  expect(result).toMatchObject({ nextScreen: 'P-02', complete: false, eligible: true });
  expect(result.derivedFields?.emergencia_abierta).toBeUndefined();
});

it('ends the HU-01 a HU-05 intake on fetal wellbeing (HU-05) without offering P-06 or P-04', () => {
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
    }),
  ).toMatchObject({ nextScreen: 'P-05', complete: true, errors: [] });
  expect(INTAKE_FLOW).toEqual(['P-01', 'P-02', 'P-03', 'P-05']);
  expect(['P-04', 'P-06', 'P-09', 'P-22'].some(isIntakeScreen)).toBe(false);
});

it('requires the fetal category chosen by the professional and never infers it', () => {
  const traced = {
    fcf: 145,
    variabilidad: 'Normal',
    aceleraciones: 'Presentes',
    desaceleraciones: 'Ninguna',
  };
  const missing = rules.evaluate('P-05', traced);
  expect(missing.errors).toEqual(['Categoría del trazado: Complete este campo para continuar.']);
  expect(missing.alerts.join(' ')).not.toMatch(/regla clínica aprobada/);
  expect(missing.derivedFields?.categoria_fetal).toBeUndefined();
  for (const category of ['I', 'II', 'III', 'Sin monitoría (solo auscultación)']) {
    const result = rules.evaluate('P-05', { ...traced, categoria_fetal: category });
    expect(result).toMatchObject({ errors: [], nextScreen: 'P-05', complete: true });
    expect(result.derivedFields?.categoria_fetal).toBeUndefined();
  }
});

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
it('rejects a future admission time', () => {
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
});

it('keeps the required-field rules of the motor for the intake screens', () => {
  expect(isFieldRequired('fcf', 'P-05', {})).toBe(true);
  expect(isFieldRequired('campo_inexistente', 'P-05', {})).toBe(false);
});

describe('paquetes publicados por ruleSetId', () => {
  afterEach(() => resetRegisteredRulePackages());

  const withThreshold = (dias: number) => {
    const payload = JSON.parse(JSON.stringify(formDefinitions)) as {
      reglas: { id: string; condicion: { all: { variable: string; valor: unknown }[] } }[];
    };
    const rule = payload.reglas.find((item) => item.id === 'AP-006')!;
    rule.condicion.all.find((item) => item.variable === 'eg_dias_total')!.valor = dias;
    return payload as unknown as Record<string, unknown>;
  };

  it('evalúa cada visita con su paquete y deja intacto el empaquetado', () => {
    registerRulePackage('pkg-280', withThreshold(280));
    registerRulePackage('pkg-280', withThreshold(1));
    expect(isRulePackageRegistered('pkg-280')).toBe(true);
    const published = createRulesAdapter('pkg-280', () => '2026-12-03T12:00:00Z');
    expect(published.ruleSetId).toBe('pkg-280');
    // Con el umbral publicado en 280 días, 38+2 ya no cumple la regla de elegibilidad.
    expect(published.evaluate('P-01', eligible).eligible).not.toBe(true);
    expect(published.evaluate('P-01', { ...eligible, eg_semanas: 40 }).eligible).toBe(true);
    expect(rules.evaluate('P-01', eligible).eligible).toBe(true);
    expect(formDefinitionsFor('pkg-280').version).toBe(formDefinitions.version);
    expect(formDefinitionsFor()).toBe(formDefinitions);
    expect(isFieldVisible('eg_semanas', {}, 'pkg-280')).toBe(true);
    expect(isFieldRequired('eg_semanas', 'P-01', {}, 'pkg-280')).toBe(true);
    resetRegisteredRulePackages();
    expect(isRulePackageRegistered('pkg-280')).toBe(false);
  });

  it('expone la versión del evaluador para validar compatibilidad', () => {
    expect(EVALUATOR_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
