/**
 * Tests for the email code format rules.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  EMAIL_CODE_POLICY,
  isEmailCodeFormatValid,
  normalizeEmailCode,
  type EmailCodePolicy,
} from '../../../../src/features/authentication/domain/email-code-policy';

const NUMERIC: EmailCodePolicy = { ...EMAIL_CODE_POLICY, length: 6, charset: 'numeric' };
const ALPHANUMERIC: EmailCodePolicy = { ...EMAIL_CODE_POLICY, length: 6, charset: 'alphanumeric' };

describe('EMAIL_CODE_POLICY', () => {
  it('uses a 6 character code by default', () => {
    expect(EMAIL_CODE_POLICY.length).toBe(6);
  });
});

describe('normalizeEmailCode', () => {
  it('drops every space and keeps digits as typed', () => {
    expect(normalizeEmailCode(' 123 456 ', NUMERIC)).toBe('123456');
  });

  it('upper cases an alphanumeric code', () => {
    expect(normalizeEmailCode('a1b2 c3', ALPHANUMERIC)).toBe('A1B2C3');
  });
});

describe('isEmailCodeFormatValid', () => {
  it.each(['123456', '000000'])('accepts the numeric code %s', (code) => {
    expect(isEmailCodeFormatValid(code, NUMERIC)).toBe(true);
  });

  it.each(['12345', '1234567', '12345a', 'A1B2C3', ''])('rejects %j as numeric', (code) => {
    expect(isEmailCodeFormatValid(code, NUMERIC)).toBe(false);
  });

  it.each(['A1B2C3', '123456', 'ABCDEF'])('accepts the alphanumeric code %s', (code) => {
    expect(isEmailCodeFormatValid(code, ALPHANUMERIC)).toBe(true);
  });

  it.each(['a1b2c3', 'A1B2C', 'A1-2C3'])('rejects %j as alphanumeric', (code) => {
    expect(isEmailCodeFormatValid(code, ALPHANUMERIC)).toBe(false);
  });

  it('follows the configured length', () => {
    expect(isEmailCodeFormatValid('1234', { ...NUMERIC, length: 4 })).toBe(true);
    expect(isEmailCodeFormatValid('123456', { ...NUMERIC, length: 4 })).toBe(false);
  });
});
