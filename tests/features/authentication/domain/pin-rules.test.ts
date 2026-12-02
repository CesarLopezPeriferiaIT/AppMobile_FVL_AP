/**
 * Tests for the PIN rules: format, attempts and constant-time comparison.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  constantTimeEqual,
  isPinExpired,
  isPinFormatValid,
  isSimplePin,
  PIN_LENGTH,
  remainingAttempts,
} from '../../../../src/features/authentication/domain/pin-rules';

describe('isPinFormatValid', () => {
  it('requires exactly four digits', () => {
    expect(PIN_LENGTH).toBe(4);
    expect(isPinFormatValid('4831')).toBe(true);
  });

  it.each(['', '123', '12345', '12a4', ' 1234', '12.4', '１２３４'])('rejects %j', (pin) => {
    expect(isPinFormatValid(pin)).toBe(false);
  });
});

describe('free PIN', () => {
  it.each(['1234', '1111', '0000', '9876'])('accepts %s: only the format is checked', (pin) => {
    expect(isPinFormatValid(pin)).toBe(true);
  });
});

describe('remainingAttempts', () => {
  it('counts down and never goes below zero', () => {
    expect(remainingAttempts(0, 10)).toBe(10);
    expect(remainingAttempts(9, 10)).toBe(1);
    expect(remainingAttempts(12, 10)).toBe(0);
  });
});

describe('constantTimeEqual', () => {
  it.each([
    ['abc', 'abc', true],
    ['abc', 'abd', false],
    ['abc', 'ab', false],
    ['', '', true],
    ['', 'a', false],
  ])('compares %j and %j as %s', (left, right, expected) => {
    expect(constantTimeEqual(left, right)).toBe(expected);
  });

  it('reads every character of both values', () => {
    const left = { length: 3, charCodeAt: jest.fn(() => 97) };
    const right = { length: 3, charCodeAt: jest.fn(() => 98) };
    constantTimeEqual(left as unknown as string, right as unknown as string);
    expect(left.charCodeAt).toHaveBeenCalledTimes(3);
    expect(right.charCodeAt).toHaveBeenCalledTimes(3);
  });
});

const ALL_PATTERNS = ['repeated', 'ascending', 'descending'] as const;
const DAY = 24 * 60 * 60 * 1000;

describe('isSimplePin', () => {
  it.each([
    ['1111', 'repeated'],
    ['0000', 'repeated'],
    ['1234', 'ascending'],
    ['6789', 'ascending'],
    ['3456', 'ascending'],
    ['0123', 'ascending'],
    ['4321', 'descending'],
    ['9876', 'descending'],
  ] as const)('detects %s as %s', (pin, pattern) => {
    expect(isSimplePin(pin, [pattern])).toBe(true);
    expect(isSimplePin(pin, ALL_PATTERNS)).toBe(true);
  });

  it.each(['4831', '1357', '2580', '1212', '1123', '8901', '2109'])('accepts %s', (pin) => {
    expect(isSimplePin(pin, ALL_PATTERNS)).toBe(false);
  });

  it('only checks the configured patterns', () => {
    expect(isSimplePin('1234', ['repeated'])).toBe(false);
    expect(isSimplePin('1111', ['ascending', 'descending'])).toBe(false);
  });

  it('is disabled with null or with no patterns', () => {
    expect(isSimplePin('1111', null)).toBe(false);
    expect(isSimplePin('1234', [])).toBe(false);
  });
});

describe('isPinExpired', () => {
  it('expires exactly when the validity days have passed', () => {
    expect(isPinExpired(0, 90 * DAY - 1, 90)).toBe(false);
    expect(isPinExpired(0, 90 * DAY, 90)).toBe(true);
  });

  it('never expires with the rule disabled', () => {
    expect(isPinExpired(0, 10_000 * DAY, null)).toBe(false);
  });
});
