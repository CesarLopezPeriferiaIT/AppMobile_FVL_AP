import {
  formatDateOnlyForDisplay,
  formatDateOnlyForStorage,
  parseDateOnly,
} from '../../../../src/features/atencion-parto/presentation/date-only';

describe('date-only clinical date conversion', () => {
  it('displays the date in Colombian day/month/year order while keeping ISO storage', () => {
    expect(formatDateOnlyForDisplay('2000-05-10')).toBe('10/05/2000');
    expect(formatDateOnlyForStorage(new Date(2000, 4, 10, 12))).toBe('2000-05-10');
  });

  it('rejects impossible calendar dates and leaves the capture unset', () => {
    expect(parseDateOnly('2000-02-30')).toBeNull();
    expect(formatDateOnlyForDisplay('2000-02-30')).toBeNull();
  });

  it('returns a local date with the same components for valid ISO dates', () => {
    const date = parseDateOnly('2000-05-10');
    expect(date?.getFullYear()).toBe(2000);
    expect(date?.getMonth()).toBe(4);
    expect(date?.getDate()).toBe(10);
  });
});
