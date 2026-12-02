/**
 * Tests for the account status rules (SUPUESTO pendiente de negocio).
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  getAccountIssue,
  isAccountStatus,
} from '../../../../src/features/authentication/domain/account-rules';

describe('account rules', () => {
  it.each(['I', 'C', 'D'] as const)('reports %s as its own issue', (status) => {
    expect(getAccountIssue(status)).toBe(status);
  });

  it('has no issue for an active account', () => {
    expect(getAccountIssue('A')).toBeNull();
  });

  it.each([
    ['A', true],
    ['D', true],
    ['a', false],
    ['X', false],
    [undefined, false],
    [1, false],
  ])('recognizes %p as status: %s', (value, expected) => {
    expect(isAccountStatus(value)).toBe(expected);
  });
});
