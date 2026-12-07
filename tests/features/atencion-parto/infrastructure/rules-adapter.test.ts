import { createRulesAdapter } from '../../../../src/features/atencion-parto/infrastructure/rules-adapter';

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
    ...eligible, eg_semanas: 30, emergency_entry: true,
  });
  expect(ineligibleEmergency).toMatchObject({ eligible: false, complete: true, nextScreen: 'P-01' });
  expect(ineligibleEmergency.derivedFields?.emergencia_abierta).toBeUndefined();
});
it('preserves validation and the exact version of the existing motor', () => {
  expect(rules.evaluate('P-01', {}).errors.length).toBeGreaterThan(0);
  expect(() => createRulesAdapter('other-version', () => '')).toThrow('RULE_VERSION_UNAVAILABLE');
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

it('routes through fetal wellbeing and emergency triage before ordinary gynecological assessment', () => {
  expect(rules.evaluate('P-03', {
    tas:120,tad:80,fc_materna:80,fr:18,temperatura:37,spo2:98,
    peso_kg:70,talla_cm:160,
  }).nextScreen).toBe('P-05');
  expect(rules.evaluate('P-05', {
    fcf:140,variabilidad:'Normal',aceleraciones:'Presentes',
    desaceleraciones:'Ninguna',categoria_fetal:'I',
  }).nextScreen).toBe('P-06');
  expect(rules.evaluate('P-06', {
    sangrado_tamizaje:false,prolapso_tamizaje:false,
  }).nextScreen).toBe('P-04');
});

it('accepts an independent unavailable weight or height flag without calculating BMI', () => {
  const shared = {
    tas:120,tad:80,fc_materna:80,fr:18,temperatura:37,spo2:98,
    peso_kg:70,talla_cm:160,
  };
  expect(rules.evaluate('P-03', { ...shared, peso_no_disponible:true, peso_kg:null }).errors).toEqual([]);
  expect(rules.evaluate('P-03', { ...shared, talla_no_disponible:true, talla_cm:null }).errors).toEqual([]);
  expect(rules.evaluate('P-03', { ...shared, talla_no_disponible:true, talla_cm:null }).derivedFields?.imc).toBeUndefined();
});

it('rejects future admission time and fractional dilation; permits optional membranes and whole-number effacement', () => {
  expect(rules.evaluate('P-02', {
    fecha_nacimiento:'2000-05-10',fecha_ingreso:'2026-12-03T13:00:00Z',
    gestaciones:1,partos:0,cesareas:0,abortos:0,
  }).errors.join(' ')).toMatch(/hora de ingreso/i);
  expect(rules.evaluate('P-04', {
    contracciones_10:3,duracion_contracciones:40,dilatacion:4.5,borramiento:35,
  }).errors.length).toBeGreaterThan(0);
  expect(rules.evaluate('P-04', {
    contracciones_10:3,duracion_contracciones:40,dilatacion:4,borramiento:35,
  }).errors).toEqual([]);
});
