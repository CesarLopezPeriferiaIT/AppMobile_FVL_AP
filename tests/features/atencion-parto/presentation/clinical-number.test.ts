import { parseClinicalNumber } from '../../../../src/features/atencion-parto/presentation/clinical-number';

it.each(['4.5', '4,5', '1e2', '0x10', 'NaN', 'Infinity', '1/2'])(
  'rejects invalid integer %s without silent coercion',
  (value) => {
    expect(parseClinicalNumber(value, { tipo: 'entero' })).toHaveProperty('error');
  },
);
it.each([
  ['37,9', 37.9],
  ['37.9', 37.9],
  ['70', 70],
  [' 70,5 ', 70.5],
  ['0', 0],
])('converts %s to a finite JSON number', (value, expected) => {
  expect(parseClinicalNumber(value, { tipo: 'decimal', precision: 1 })).toEqual({
    value: expected,
  });
});
it.each(['37,', '37,95', '37.95', '1.234,5', '1,2,3'])(
  'rejects incomplete or excess decimal precision %s',
  (value) => {
    expect(parseClinicalNumber(value, { tipo: 'decimal', precision: 1 })).toHaveProperty('error');
  },
);
it.each(['', '   ', null])('keeps empty %s as null for required-field validation', (value) => {
  expect(parseClinicalNumber(value, { tipo: 'entero' })).toEqual({ value: null });
});
it('leaves out-of-range values to the existing clinical confirmation flow', () => {
  expect(parseClinicalNumber('300', { tipo: 'entero', rango: [50, 250] })).toEqual({ value: 300 });
});
