/**
 * Tests for the exponential backoff with cap and jitter.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  hasExhaustedAttempts,
  RETRY_POLICY,
  retryDelayMs,
} from '../../../../src/features/offline/domain/retry-policy';

const policy = { baseDelayMs: 1_000, maxDelayMs: 10_000, maxAttempts: 3 };

describe('retryDelayMs', () => {
  it('doubles the wait on each attempt (upper bound of the jitter)', () => {
    const waits = [1, 2, 3, 4].map((attempts) => retryDelayMs(attempts, 0.999999, policy));
    expect(waits).toEqual([1_000, 2_000, 4_000, 8_000]);
  });

  it('never exceeds the cap', () => {
    expect(retryDelayMs(30, 0.999999, policy)).toBe(10_000);
  });

  it('applies equal jitter: between half and the whole wait', () => {
    expect(retryDelayMs(1, 0, policy)).toBe(500);
    expect(retryDelayMs(1, 0.5, policy)).toBe(750);
  });

  it('treats zero attempts as the first one', () => {
    expect(retryDelayMs(0, 0, policy)).toBe(500);
  });

  it('uses 30 s as the base and 30 min as the cap by default', () => {
    expect(retryDelayMs(1, 0.999999, RETRY_POLICY)).toBe(30_000);
    expect(retryDelayMs(99, 0.9999999, RETRY_POLICY)).toBe(30 * 60_000);
  });
});

describe('hasExhaustedAttempts', () => {
  it('is true from maxAttempts on', () => {
    expect(hasExhaustedAttempts(2, policy)).toBe(false);
    expect(hasExhaustedAttempts(3, policy)).toBe(true);
  });
});
