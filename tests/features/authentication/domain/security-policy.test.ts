/**
 * Guards the current values of the security policy. They are PENDIENTE de
 * FVL: when FVL defines them, this test must change on purpose.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  LOCK_AFTER_BACKGROUND_MS,
  MAX_PIN_ATTEMPTS,
  OFFLINE_MAX_DAYS,
  PIN_VALIDITY_DAYS,
  securityPolicy,
  SIMPLE_PIN_PATTERNS,
} from '../../../../src/features/authentication/domain/security-policy';

describe('securityPolicy', () => {
  it('uses the values approved until FVL decides', () => {
    expect(MAX_PIN_ATTEMPTS).toBe(5);
    expect(PIN_VALIDITY_DAYS).toBe(90);
    expect(SIMPLE_PIN_PATTERNS).toEqual(['repeated', 'ascending', 'descending']);
    expect(OFFLINE_MAX_DAYS).toBe(60);
    expect(LOCK_AFTER_BACKGROUND_MS).toBeNull();
    expect(securityPolicy).toEqual({
      maxPinAttempts: 5,
      pinValidityDays: 90,
      simplePinPatterns: ['repeated', 'ascending', 'descending'],
      offlineMaxDays: 60,
      lockAfterBackgroundMs: null,
    });
  });
});
