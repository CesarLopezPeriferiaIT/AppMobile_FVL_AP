import { municipalityOptionsFor } from '../../../../src/features/atencion-parto/presentation/municipality-options';

it('reuses a 1120-municipality presentation snapshot on subsequent admissions', () => {
  const departments = [{ code: '11', name: 'Bogotá' }];
  const name = jest.fn(() => 'Bogotá');
  const municipalities = Array.from({ length: 1120 }, (_, index) => ({
    code: String(11000 + index),
    get name() {
      return name();
    },
    departmentCode: '11',
  }));
  const first = municipalityOptionsFor(departments, municipalities);
  expect(first).toHaveLength(1120);
  const reads = name.mock.calls.length;
  for (let admission = 0; admission < 10; admission++)
    expect(municipalityOptionsFor(departments, municipalities)).toBe(first);
  expect(name).toHaveBeenCalledTimes(reads);
});

it('rebuilds only when the snapshot changes, preserving the existing label contract', () => {
  const departments = [{ code: '76', name: 'Valle del Cauca' }];
  const municipalities = [{ code: '76001', name: 'Cali', departmentCode: '76' }];
  const first = municipalityOptionsFor(departments, municipalities);
  expect(first).toEqual([
    { value: 'Cali · Valle del Cauca (76001)', label: 'Cali · Valle del Cauca (76001)' },
  ]);
  const next = municipalityOptionsFor([{ code: '76', name: 'Valle' }], municipalities);
  expect(next).not.toBe(first);
  expect(next[0].label).toBe('Cali · Valle (76001)');
});
