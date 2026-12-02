/**
 * Tests for the sign in email rules.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  getEmailIssue,
  isValidEmail,
  normalizeEmail,
} from '../../../../src/features/authentication/domain/credentials-rules';

const VALID_EMAILS = [
  'a@b.co',
  'juan.romero@fundacion.org',
  'nombre+filtro@correo.com.co',
  'user_name-1@sub.dominio.edu',
  "o'brien@example.com",
  'x@a-b.io',
  `${'a'.repeat(64)}@b.co`,
];

const INVALID_EMAILS = [
  '',
  'a@b',
  'a@@b.co',
  'a b@c.co',
  'a@.co',
  'a@b..co',
  'a@b.co.',
  '.a@b.co',
  'a.@b.co',
  'a..b@c.co',
  '@b.co',
  'a@',
  'ab.co',
  'a@b.c',
  'a@b.c0',
  'a@b.123',
  'a@-b.co',
  'a@b-.co',
  'a@b_c.co',
  'a@b.co\t',
  'a,b@c.co',
  'a(b)@c.co',
  `${'a'.repeat(65)}@b.co`,
  `a@${'b'.repeat(250)}.co`,
];

describe('isValidEmail', () => {
  it.each(VALID_EMAILS)('accepts %j', (email) => {
    expect(isValidEmail(email)).toBe(true);
  });

  it.each(INVALID_EMAILS)('rejects %j', (email) => {
    expect(isValidEmail(email)).toBe(false);
  });

  it('rejects addresses longer than 254 characters', () => {
    const local = 'a'.repeat(64);
    const domain = `${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(63)}.co`;
    const email = `${local}@${domain}`;
    expect(email.length).toBeGreaterThan(254);
    expect(isValidEmail(email)).toBe(false);
  });
});

describe('normalizeEmail', () => {
  it('trims surrounding spaces and lowercases', () => {
    expect(normalizeEmail('  Juan.Romero@Fundacion.ORG \n')).toBe('juan.romero@fundacion.org');
  });

  it('keeps inner spaces so validation rejects them', () => {
    expect(isValidEmail(normalizeEmail(' a b@c.co '))).toBe(false);
  });
});

describe('getEmailIssue', () => {
  it('reports an empty email as required', () => {
    expect(getEmailIssue(normalizeEmail('   '))).toBe('required');
  });

  it('reports a malformed email as invalid', () => {
    expect(getEmailIssue('a@b')).toBe('invalid');
  });

  it('accepts a well-formed email', () => {
    expect(getEmailIssue('a@b.co')).toBeNull();
  });
});
