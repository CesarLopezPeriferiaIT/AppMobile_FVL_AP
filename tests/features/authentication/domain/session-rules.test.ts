/**
 * Tests for the session time rules: token expiry with its one-minute refresh
 * margin, the offline window and the lock after background.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  isExpired,
  isOfflineWindowExpired,
  needsRefresh,
  shouldLockAfterBackground,
} from '../../../../src/features/authentication/domain/session-rules';
import { tokens } from '../../../support/fakes';

const EXPIRES_AT = 1_000_000;
const session = tokens({ expiresAt: EXPIRES_AT });

describe('isExpired', () => {
  it('is false before the expiry instant', () => {
    expect(isExpired(session, EXPIRES_AT - 1)).toBe(false);
  });

  it('is true exactly at and after the expiry instant', () => {
    expect(isExpired(session, EXPIRES_AT)).toBe(true);
    expect(isExpired(session, EXPIRES_AT + 1)).toBe(true);
  });
});

describe('needsRefresh', () => {
  it('is false with more than one minute left', () => {
    expect(needsRefresh(session, EXPIRES_AT - 60_001)).toBe(false);
  });

  it('is true from one minute before the expiry', () => {
    expect(needsRefresh(session, EXPIRES_AT - 60_000)).toBe(true);
    expect(needsRefresh(session, EXPIRES_AT - 1)).toBe(true);
  });

  it('is true once the token expired', () => {
    expect(needsRefresh(session, EXPIRES_AT + 1)).toBe(true);
  });
});

describe('isOfflineWindowExpired', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('is never expired while the policy is disabled (null)', () => {
    expect(isOfflineWindowExpired(0, 10_000 * DAY, null)).toBe(false);
  });

  it('is not expired exactly at the limit and is expired right after', () => {
    expect(isOfflineWindowExpired(0, 7 * DAY, 7)).toBe(false);
    expect(isOfflineWindowExpired(0, 7 * DAY + 1, 7)).toBe(true);
  });

  it('treats a zero-day window as expired once any time passed', () => {
    expect(isOfflineWindowExpired(100, 100, 0)).toBe(false);
    expect(isOfflineWindowExpired(100, 101, 0)).toBe(true);
  });
});

describe('shouldLockAfterBackground', () => {
  it('never locks while the policy is disabled (null)', () => {
    expect(shouldLockAfterBackground(0, 1_000_000, null)).toBe(false);
  });

  it('does not lock without a background timestamp', () => {
    expect(shouldLockAfterBackground(null, 1_000_000, 1_000)).toBe(false);
  });

  it('locks from the configured time on', () => {
    expect(shouldLockAfterBackground(0, 999, 1_000)).toBe(false);
    expect(shouldLockAfterBackground(0, 1_000, 1_000)).toBe(true);
  });
});
