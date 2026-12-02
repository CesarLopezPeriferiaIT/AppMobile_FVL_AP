/**
 * Tests for renewing the session on a sync trigger only when it is needed.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { RefreshOutcome } from '../../../../src/features/authentication/application/refresh-session';
import { syncSessionIfNeeded } from '../../../../src/features/authentication/application/sync-session';
import { createFakeTokenStore, tokens } from '../../../support/fakes';

const EXPIRES_AT = 1_000_000;

const setup = (
  stored = tokens({ expiresAt: EXPIRES_AT }),
  outcome: RefreshOutcome = 'refreshed',
) => {
  const refresh = jest.fn(async (): Promise<RefreshOutcome> => outcome);
  return {
    refresh,
    run: (now: number) =>
      syncSessionIfNeeded({ tokenStore: createFakeTokenStore(stored), refresh, now: () => now }),
  };
};

describe('syncSessionIfNeeded', () => {
  it('skips while synced and the token has time left', async () => {
    const { run, refresh } = setup();
    expect(await run(EXPIRES_AT - 10 * 60_000)('sync-ok')).toBe('skipped');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('refreshes a token about to expire even when synced', async () => {
    const { run, refresh } = setup();
    expect(await run(EXPIRES_AT - 30_000)('sync-ok')).toBe('refreshed');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it.each<RefreshOutcome>(['refreshed', 'rejected', 'unavailable'])(
    'tries while reauth-required and reports %s',
    async (outcome) => {
      const { run } = setup(tokens({ expiresAt: EXPIRES_AT }), outcome);
      expect(await run(EXPIRES_AT - 10 * 60_000)('reauth-required')).toBe(outcome);
    },
  );

  it('skips without tokens: only credentials can reopen the session', async () => {
    const refresh = jest.fn(async (): Promise<RefreshOutcome> => 'refreshed');
    const run = syncSessionIfNeeded({
      tokenStore: createFakeTokenStore(null),
      refresh,
      now: () => 0,
    });
    expect(await run('reauth-required')).toBe('skipped');
    expect(refresh).not.toHaveBeenCalled();
  });
});
