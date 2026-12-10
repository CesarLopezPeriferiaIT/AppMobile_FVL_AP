import {
  REFERRAL_GROUPS,
  referralCapture,
} from '../../../../src/features/atencion-parto/domain/referral-criteria';

const none = Object.fromEntries(REFERRAL_GROUPS.map((group) => [group.noneKey, true]));
it('requires a selection or explicit None for all four groups', () => {
  const empty = referralCapture({});
  expect(empty.errors).toHaveLength(4);
  expect(empty.fields.criterio_remision).toBeNull();
  const valid = referralCapture({ ...none, partos: 0, imc: 25, edad_anios: 26 });
  expect(valid.errors).toEqual([]);
  expect(valid.fields.criterio_remision).toBe(false);
});
it.each([
  ['partos', 4, 'remision_antecedentes_partos'],
  ['imc', 30.1, 'remision_antecedentes_imc'],
  ['edad_anios', 14, 'remision_sociales_edad'],
  ['edad_anios', 39, 'remision_sociales_edad'],
])('uses V3 automatic criterion %s=%s and clears contradictory None', (field, value, key) => {
  const result = referralCapture({ ...none, [field]: value });
  expect(result.errors).toEqual([]);
  expect(result.fields[key]).toBe(true);
  expect(result.fields.criterio_remision).toBe(true);
});
it.each([
  ['partos', 3],
  ['imc', 30],
  ['edad_anios', 15],
  ['edad_anios', 38],
])('does not mark an automatic criterion at %s=%s', (field, value) => {
  expect(referralCapture({ ...none, [field]: value }).fields.criterio_remision).toBe(false);
});
it('does not infer lab values or diagnoses and retains missing automatic inputs as unknown', () => {
  const result = referralCapture(none);
  expect(result.fields.remision_antecedentes_imc).toBeNull();
  expect(result.fields.remision_hematologicas_anemia).toBeUndefined();
});
