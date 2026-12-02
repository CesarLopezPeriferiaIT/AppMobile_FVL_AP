/**
 * Tests for enrolling and unlocking with the PIN: attempts counter, blocking, expiry and the
 * offline window.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  enrollPin,
  unlockWithPin,
} from '../../../../src/features/authentication/application/pin-access';
import type { PinHasher } from '../../../../src/features/authentication/application/ports';
import {
  createFakePinStore,
  createFakeTokenStore,
  createFakeUserStore,
  fakeHasher,
  tokens,
  USER,
  verifierFor,
} from '../../../support/fakes';

const DAY = 24 * 60 * 60 * 1000;
const NO_SIMPLE_RULE = { simplePinPatterns: null };
const PIN = '4831';

describe('enrollPin', () => {
  it('stores salt and hash bound to the enrolled user and resets the counter', async () => {
    const pinStore = createFakePinStore({ attempts: 7 });
    const userStore = createFakeUserStore({ user: USER, lastServerValidationAt: 1 });
    expect(
      await enrollPin({
        pinStore,
        hasher: fakeHasher,
        userStore,
        now: () => 1,
        policy: NO_SIMPLE_RULE,
      })(PIN),
    ).toEqual({
      kind: 'enrolled',
    });
    expect(pinStore.current()).toEqual({ verifier: verifierFor(PIN), attempts: 0 });
  });

  it.each(['1234', '1111'])('enrolls %s: any four digits are accepted', async (pin) => {
    const pinStore = createFakePinStore();
    const outcome = await enrollPin({
      pinStore,
      hasher: fakeHasher,
      userStore: createFakeUserStore({ user: USER, lastServerValidationAt: 1 }),
      now: () => 1,
      policy: NO_SIMPLE_RULE,
    })(pin);
    expect(outcome).toEqual({ kind: 'enrolled' });
    expect(pinStore.current().verifier).toEqual(verifierFor(pin));
  });

  it.each(['12', '12345', '12a4'])('rejects %s by format without storing anything', async (pin) => {
    const pinStore = createFakePinStore();
    const outcome = await enrollPin({
      pinStore,
      hasher: fakeHasher,
      userStore: createFakeUserStore({ user: USER, lastServerValidationAt: 1 }),
      now: () => 1,
      policy: NO_SIMPLE_RULE,
    })(pin);
    expect(outcome).toEqual({ kind: 'rejected' });
    expect(pinStore.current().verifier).toBeNull();
  });

  it('fails when there is no enrolled user', async () => {
    await expect(
      enrollPin({
        pinStore: createFakePinStore(),
        hasher: fakeHasher,
        userStore: createFakeUserStore(),
        now: () => 1,
        policy: NO_SIMPLE_RULE,
      })(PIN),
    ).rejects.toMatchObject({ code: 'unknown' });
  });
});

describe('enrollPin security policy', () => {
  const enroll = (
    simplePinPatterns: Parameters<typeof enrollPin>[0]['policy']['simplePinPatterns'],
  ) => {
    const pinStore = createFakePinStore();
    const run = enrollPin({
      pinStore,
      hasher: fakeHasher,
      userStore: createFakeUserStore({ user: USER, lastServerValidationAt: 1 }),
      now: () => 42,
      policy: { simplePinPatterns },
    });
    return { run, pinStore };
  };

  it('stores when the PIN was created, for its validity', async () => {
    const { run, pinStore } = enroll(null);
    await run(PIN);
    expect(pinStore.current().verifier?.createdAt).toBe(42);
  });

  it.each(['1111', '1234', '9876'])(
    'rejects %s as too simple when the rule is enabled, storing nothing',
    async (pin) => {
      const { run, pinStore } = enroll(['repeated', 'ascending', 'descending']);
      expect(await run(pin)).toEqual({ kind: 'too-simple' });
      expect(pinStore.current().verifier).toBeNull();
    },
  );

  it('accepts a simple PIN whose pattern is not configured', async () => {
    const { run } = enroll(['repeated']);
    expect(await run('1234')).toEqual({ kind: 'enrolled' });
  });
});

describe('unlockWithPin', () => {
  const setup = (
    options: {
      readonly attempts?: number;
      readonly lastServerValidationAt?: number;
      readonly now?: number;
      readonly offlineMaxDays?: number | null;
      readonly pinValidityDays?: number | null;
      readonly createdAt?: number;
      readonly hasher?: PinHasher;
    } = {},
  ) => {
    const pinStore = createFakePinStore({
      verifier: verifierFor(PIN, options.createdAt ?? 1),
      attempts: options.attempts ?? 0,
    });
    const userStore = createFakeUserStore({
      user: USER,
      lastServerValidationAt: options.lastServerValidationAt ?? 0,
    });
    const tokenStore = createFakeTokenStore(tokens());
    const run = unlockWithPin({
      pinStore,
      hasher: options.hasher ?? fakeHasher,
      userStore,
      tokenStore,
      now: () => options.now ?? 1,
      policy: {
        maxPinAttempts: 3,
        offlineMaxDays: options.offlineMaxDays ?? null,
        pinValidityDays: options.pinValidityDays ?? null,
      },
    });
    return { run, pinStore, tokenStore };
  };

  it('unlocks with the right PIN and resets the counter', async () => {
    const { run, pinStore } = setup({ attempts: 2 });
    expect(await run(PIN)).toEqual({ kind: 'unlocked' });
    expect(pinStore.current().attempts).toBe(0);
  });

  it('reports the remaining attempts after a wrong PIN', async () => {
    const { run, pinStore } = setup();
    expect(await run('0000')).toEqual({ kind: 'wrong', remainingAttempts: 2 });
    expect(pinStore.current().attempts).toBe(1);
  });

  it('stores the increased counter before comparing', async () => {
    const pinStore = createFakePinStore({ verifier: verifierFor(PIN), attempts: 1 });
    let attemptsWhileHashing = -1;
    const spyHasher: PinHasher = {
      ...fakeHasher,
      hash: async (pin, salt) => {
        attemptsWhileHashing = pinStore.current().attempts;
        return fakeHasher.hash(pin, salt);
      },
    };
    await unlockWithPin({
      pinStore,
      hasher: spyHasher,
      userStore: createFakeUserStore({ user: USER, lastServerValidationAt: 0 }),
      tokenStore: createFakeTokenStore(tokens()),
      now: () => 1,
      policy: { maxPinAttempts: 3, offlineMaxDays: null, pinValidityDays: null },
    })(PIN);
    expect(attemptsWhileHashing).toBe(2);
  });

  it('keeps the attempt counted if the check is interrupted after storing it', async () => {
    const { pinStore } = setup();
    const interrupted: PinHasher = {
      ...fakeHasher,
      hash: async () => {
        throw new Error('app closed');
      },
    };
    const run = unlockWithPin({
      pinStore,
      hasher: interrupted,
      userStore: createFakeUserStore({ user: USER, lastServerValidationAt: 0 }),
      tokenStore: createFakeTokenStore(tokens()),
      now: () => 1,
      policy: { maxPinAttempts: 3, offlineMaxDays: null, pinValidityDays: null },
    });
    await expect(run(PIN)).rejects.toThrow('app closed');
    expect(pinStore.current().attempts).toBe(1);
  });

  it('blocks and discards the PIN and the session tokens on the last wrong attempt', async () => {
    const { run, pinStore, tokenStore } = setup({ attempts: 2 });
    expect(await run('0000')).toEqual({ kind: 'blocked' });
    expect(pinStore.current()).toEqual({ verifier: null, attempts: 0 });
    expect(tokenStore.current()).toBeNull();
  });

  it('stays blocked even with the right PIN once the attempts ran out', async () => {
    const { run, pinStore, tokenStore } = setup({ attempts: 3 });
    expect(await run(PIN)).toEqual({ kind: 'blocked' });
    expect(pinStore.current().verifier).toBeNull();
    expect(tokenStore.current()).toBeNull();
  });

  it('keeps the session tokens after a wrong PIN that does not block', async () => {
    const { run, tokenStore } = setup();
    await run('0000');
    expect(tokenStore.current()).toEqual(tokens());
  });

  it('unlocks offline: only the PIN and the local stores are involved', async () => {
    const tokenStore = { ...createFakeTokenStore(tokens()), load: jest.fn(async () => null) };
    const run = unlockWithPin({
      pinStore: createFakePinStore({ verifier: verifierFor(PIN) }),
      hasher: fakeHasher,
      userStore: createFakeUserStore({ user: USER, lastServerValidationAt: 0 }),
      tokenStore,
      now: () => 1,
      policy: { maxPinAttempts: 3, offlineMaxDays: null, pinValidityDays: null },
    });
    expect(await run('0000')).toMatchObject({ kind: 'wrong' });
    expect(await run(PIN)).toEqual({ kind: 'unlocked' });
    expect(tokenStore.load).not.toHaveBeenCalled();
  });

  it('reports not-enrolled without a verifier', async () => {
    const run = unlockWithPin({
      pinStore: createFakePinStore(),
      hasher: fakeHasher,
      userStore: createFakeUserStore({ user: USER, lastServerValidationAt: 0 }),
      tokenStore: createFakeTokenStore(tokens()),
      now: () => 1,
      policy: { maxPinAttempts: 3, offlineMaxDays: null, pinValidityDays: null },
    });
    expect(await run(PIN)).toEqual({ kind: 'not-enrolled' });
  });

  it('unlocks with the device PIN, which carries no user data', async () => {
    const { run, pinStore } = setup();
    expect(Object.keys(pinStore.current().verifier ?? {}).sort()).toEqual([
      'createdAt',
      'hash',
      'salt',
    ]);
    expect(await run(PIN)).toEqual({ kind: 'unlocked' });
  });

  describe('offline window (enabled here; disabled by the current policy)', () => {
    it('lets the PIN in while inside the window', async () => {
      const { run } = setup({ offlineMaxDays: 7, lastServerValidationAt: 0, now: 7 * DAY });
      expect(await run(PIN)).toEqual({ kind: 'unlocked' });
    });

    it('asks for a connection after the window, resetting the counter', async () => {
      const { run, pinStore } = setup({
        offlineMaxDays: 7,
        lastServerValidationAt: 0,
        now: 7 * DAY + 1,
        attempts: 1,
      });
      expect(await run(PIN)).toEqual({ kind: 'offline-expired' });
      expect(pinStore.current()).toEqual({ verifier: verifierFor(PIN), attempts: 0 });
    });

    it('never applies while the window is disabled (null)', async () => {
      const { run } = setup({ offlineMaxDays: null, lastServerValidationAt: 0, now: 999 * DAY });
      expect(await run(PIN)).toEqual({ kind: 'unlocked' });
    });
  });

  it('asks for a new PIN once the validity ran out, without spending an attempt', async () => {
    const { run, pinStore, tokenStore } = setup({
      createdAt: 0,
      now: 90 * DAY,
      pinValidityDays: 90,
      attempts: 2,
    });
    expect(await run(PIN)).toEqual({ kind: 'pin-expired' });
    expect(pinStore.current()).toEqual({ verifier: null, attempts: 0 });
    expect(tokenStore.current()).toBeNull();
  });

  it('reports the expiry even with a wrong PIN', async () => {
    const { run } = setup({ createdAt: 0, now: 91 * DAY, pinValidityDays: 90 });
    expect(await run('0000')).toEqual({ kind: 'pin-expired' });
  });

  it('keeps the PIN valid the day before it expires', async () => {
    const { run } = setup({ createdAt: 0, now: 90 * DAY - 1, pinValidityDays: 90 });
    expect(await run(PIN)).toEqual({ kind: 'unlocked' });
  });

  it('never expires the PIN when the validity is disabled', async () => {
    const { run } = setup({ createdAt: 0, now: 3650 * DAY, pinValidityDays: null });
    expect(await run(PIN)).toEqual({ kind: 'unlocked' });
  });

  it('unlocks offline with the PIN: no network port is involved', async () => {
    const { run } = setup({ lastServerValidationAt: 0, now: 59 * DAY, pinValidityDays: 90 });
    expect(await run(PIN)).toEqual({ kind: 'unlocked' });
  });
});
