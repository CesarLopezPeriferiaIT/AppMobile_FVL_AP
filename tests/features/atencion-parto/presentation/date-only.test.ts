import {
  formatDateTimeForDisplay,
  formatDateTimeForStorage,
  parseClinicalDateTime,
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

  it('formats a full timestamp with the same Colombian date layout and 24h local time', () => {
    const local = new Date(2026, 11, 9, 9, 30);
    expect(formatDateTimeForDisplay(local.toISOString())).toBe('09/12/2026 09:30');
    expect(formatDateTimeForDisplay('no-date')).toBeNull();
    expect(formatDateTimeForDisplay(null)).toBeNull();
  });
});

it('stores the local calendar day and explicit offset across the midnight boundary', () => {
  const local = new Date(2026, 11, 9, 23, 30, 0);
  const stored = formatDateTimeForStorage(local);
  expect(stored.slice(0, 10)).toBe('2026-12-09');
  expect(Date.parse(stored)).toBe(local.getTime());
  expect(stored).toMatch(/T23:30:00[+-]\d{2}:\d{2}$/);
  expect(formatDateTimeForDisplay(stored)).toBe('09/12/2026 23:30');
});
it.each(['2026-12-09', '2026-02-30T12:00:00Z', '2026-12-09T25:00:00Z', '09/12/2026 12:00'])(
  'does not treat invalid or incomplete timestamp %s as a clinical datetime',
  (value) => {
    expect(parseClinicalDateTime(value)).toBeNull();
    expect(formatDateTimeForDisplay(value)).toBeNull();
  },
);
