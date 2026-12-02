/**
 * Tests for the server session check at launch: it never deletes anything and
 * never sends to the login; it only reports whether the app can sync.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { RefreshOutcome } from '../../../../src/features/authentication/application/refresh-session';
import { restoreSession } from '../../../../src/features/authentication/application/restore-session';
import { createFakeTokenStore, tokens } from '../../../support/fakes';

const EXPIRES_AT = 1_000_000;
const VALID_NOW = EXPIRES_AT - 10 * 60_000;
const ABOUT_TO_EXPIRE_NOW = EXPIRES_AT - 30_000;
const EXPIRED_NOW = EXPIRES_AT + 1;
const stored = tokens({ expiresAt: EXPIRES_AT });

const setup = (
  initial: ReturnType<typeof tokens> | null,
  now: number,
  outcome: RefreshOutcome = 'refreshed',
) => {
  const tokenStore = createFakeTokenStore(initial);
  const refresh = jest.fn(async (): Promise<RefreshOutcome> => outcome);
  return { run: restoreSession({ tokenStore, refresh, now: () => now }), tokenStore, refresh };
};

describe('restoreSession', () => {
  it('reports reauth-required when no tokens are stored', async () => {
    const { run, refresh } = setup(null, VALID_NOW);
    expect(await run()).toBe('reauth-required');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('reports sync-ok for a valid session without calling the backend', async () => {
    const { run, refresh } = setup(stored, VALID_NOW);
    expect(await run()).toBe('sync-ok');
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each([
    ['about to expire', ABOUT_TO_EXPIRE_NOW],
    ['expired', EXPIRED_NOW],
  ])('reports sync-ok when a session %s is refreshed', async (_label, now) => {
    const { run, refresh } = setup(stored, now, 'refreshed');
    expect(await run()).toBe('sync-ok');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('keeps sync-ok without network while the token is still valid', async () => {
    const { run, tokenStore } = setup(stored, ABOUT_TO_EXPIRE_NOW, 'unavailable');
    expect(await run()).toBe('sync-ok');
    expect(tokenStore.current()).toEqual(stored);
  });

  it('reports reauth-required without network and with an expired token, keeping everything', async () => {
    const { run, tokenStore } = setup(stored, EXPIRED_NOW, 'unavailable');
    expect(await run()).toBe('reauth-required');
    expect(tokenStore.current()).toEqual(stored);
  });

  it.each([
    ['about to expire', ABOUT_TO_EXPIRE_NOW],
    ['expired', EXPIRED_NOW],
  ])(
    'reports reauth-required when the refresh of a session %s is rejected, keeping everything',
    async (_label, now) => {
      const { run, tokenStore } = setup(stored, now, 'rejected');
      expect(await run()).toBe('reauth-required');
      expect(tokenStore.current()).toEqual(stored);
    },
  );

  describe('without refresh token', () => {
    const noRefresh = tokens({ expiresAt: EXPIRES_AT, refreshToken: null });

    it('reports sync-ok while the token has not expired', async () => {
      const { run, refresh } = setup(noRefresh, ABOUT_TO_EXPIRE_NOW);
      expect(await run()).toBe('sync-ok');
      expect(refresh).not.toHaveBeenCalled();
    });

    it('reports reauth-required once it expired, keeping the token and without renewing', async () => {
      const { run, tokenStore, refresh } = setup(noRefresh, EXPIRED_NOW);
      expect(await run()).toBe('reauth-required');
      expect(tokenStore.current()).toEqual(noRefresh);
      expect(refresh).not.toHaveBeenCalled();
    });
  });
});
