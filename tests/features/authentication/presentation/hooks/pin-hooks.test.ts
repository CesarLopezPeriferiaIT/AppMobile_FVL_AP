/**
 * Tests for the PIN hooks: double entry with automatic save on the fourth digit,
 * unlock outcomes and the "Usar correo" shortcut.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { act, renderHook } from '@testing-library/react-native';

import { createAppError } from '../../../../../src/core/errors/app-error';
import type { AuthServices } from '../../../../../src/features/authentication/infrastructure/auth-services';
import { useAuthStore } from '../../../../../src/features/authentication/presentation/auth-store';
import { usePinInput } from '../../../../../src/features/authentication/presentation/hooks/use-pin-input';
import { usePinSetup } from '../../../../../src/features/authentication/presentation/hooks/use-pin-setup';
import { usePinUnlock } from '../../../../../src/features/authentication/presentation/hooks/use-pin-unlock';
import { fakeServices } from '../../../../support/fake-services';

const mockServices: { current: AuthServices } = { current: fakeServices() };

const mockOffline = { current: false };

jest.mock('../../../../../src/shared/hooks/use-is-offline', () => ({
  useIsOffline: () => mockOffline.current,
}));

jest.mock('../../../../../src/features/authentication/infrastructure/auth-services', () => ({
  getAuthServices: () => mockServices.current,
}));

type Typing = { readonly pressDigit: (digit: string) => void };

const type = async (result: { readonly current: Typing }, pin: string): Promise<void> => {
  for (const digit of pin) {
    await act(async () => result.current.pressDigit(digit));
  }
};

const pressWith = async (
  result: { readonly current: Typing & { readonly submit: () => void } },
  pin: string,
): Promise<void> => {
  await type(result, pin);
  await act(async () => result.current.submit());
};

beforeEach(() => {
  mockOffline.current = false;
  mockServices.current = fakeServices();
  useAuthStore.setState({
    status: 'locked',
    login: { reason: null },
  });
});

describe('usePinInput', () => {
  it('without automatic submit keeps at most 4 digits until submit hands them over', async () => {
    const onComplete = jest.fn();
    const { result } = await renderHook(() => usePinInput(onComplete, false, false));
    await type(result, '48319');
    expect(result.current.length).toBe(4);
    expect(result.current.isComplete).toBe(true);
    expect(onComplete).not.toHaveBeenCalled();
    await act(async () => result.current.submit());
    expect(onComplete).toHaveBeenCalledWith('4831');
    expect(result.current.length).toBe(0);
  });

  it('ignores submit while incomplete or disabled', async () => {
    const onComplete = jest.fn();
    const { result, rerender } = await renderHook(
      ({ disabled }: { disabled: boolean }) => usePinInput(onComplete, disabled, false),
      { initialProps: { disabled: false } },
    );
    await type(result, '483');
    await act(async () => result.current.submit());
    await type(result, '1');
    await rerender({ disabled: true });
    await act(async () => result.current.submit());
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('hands the PIN over once on the fourth digit and empties the buffer', async () => {
    const onComplete = jest.fn();
    const { result } = await renderHook(() => usePinInput(onComplete, false));
    await type(result, '483');
    expect(result.current.length).toBe(3);
    expect(onComplete).not.toHaveBeenCalled();
    await type(result, '1');
    expect(onComplete).toHaveBeenCalledWith('4831');
    expect(result.current.length).toBe(0);
  });

  it('deletes, clears and ignores anything that is not a digit', async () => {
    const onComplete = jest.fn();
    const { result } = await renderHook(() => usePinInput(onComplete, false));
    await type(result, '4a8');
    expect(result.current.length).toBe(2);
    await act(async () => result.current.deleteDigit());
    expect(result.current.length).toBe(1);
    await act(async () => result.current.clear());
    expect(result.current.length).toBe(0);
  });

  it('ignores digits while disabled', async () => {
    const onComplete = jest.fn();
    const { result } = await renderHook(() => usePinInput(onComplete, true));
    await type(result, '4831');
    expect(result.current.length).toBe(0);
    expect(onComplete).not.toHaveBeenCalled();
  });
});

describe('usePinSetup', () => {
  const createAndConfirm = async (
    result: { readonly current: Typing & { readonly submit: () => void } },
    first: string,
    second = first,
  ): Promise<void> => {
    await pressWith(result, first);
    await pressWith(result, second);
  };

  it('asks for the PIN twice and saves it only after both entries match', async () => {
    const { result } = await renderHook(() => usePinSetup());
    expect(result.current.step).toBe('create');
    await pressWith(result, '4831');
    expect(result.current.step).toBe('confirm');
    expect(mockServices.current.enrollPin).not.toHaveBeenCalled();
    await pressWith(result, '4831');
    expect(mockServices.current.enrollPin).toHaveBeenCalledWith('4831');
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it('starts over with EX-11 when the confirmation does not match', async () => {
    const { result } = await renderHook(() => usePinSetup());
    await createAndConfirm(result, '4831', '4832');
    expect(result.current.message).toBe('Los PIN no coinciden. Intente de nuevo.');
    expect(result.current.step).toBe('create');
    expect(mockServices.current.enrollPin).not.toHaveBeenCalled();
    await createAndConfirm(result, '5927');
    expect(mockServices.current.enrollPin).toHaveBeenCalledWith('5927');
  });

  it('does not save with fewer than 4 digits', async () => {
    const { result } = await renderHook(() => usePinSetup());
    await type(result, '483');
    expect(result.current.isComplete).toBe(false);
    await act(async () => result.current.submit());
    expect(result.current.step).toBe('create');
    expect(result.current.length).toBe(3);
  });

  it('starts over with the reason when the use case rejects the PIN', async () => {
    mockServices.current = fakeServices({
      enrollPin: jest.fn(async () => ({ kind: 'rejected' as const })),
    });
    const { result } = await renderHook(() => usePinSetup());
    await createAndConfirm(result, '4831');
    expect(result.current.message).toBe('El PIN debe tener 4 dígitos.');
    expect(result.current.step).toBe('create');
    expect(useAuthStore.getState().status).toBe('locked');
  });

  it.each(['1111', '1234', '4321', '0000', '9876', '3456'])(
    'rejects %s on the first entry with EX-12, clears it and does not ask to confirm',
    async (simple) => {
      const { result } = await renderHook(() => usePinSetup());
      await pressWith(result, simple);
      expect(result.current.message).toBe(
        'El PIN es muy simple (por ejemplo 1111 o 1234). Elija otro.',
      );
      expect(result.current.step).toBe('create');
      expect(result.current.length).toBe(0);
      expect(mockServices.current.enrollPin).not.toHaveBeenCalled();
    },
  );

  it.each(['1357', '2580'])('accepts %s on the first entry and asks to confirm', async (pin) => {
    const { result } = await renderHook(() => usePinSetup());
    await pressWith(result, pin);
    expect(result.current.step).toBe('confirm');
    expect(result.current.message).toBeNull();
    await pressWith(result, pin);
    expect(mockServices.current.enrollPin).toHaveBeenCalledWith(pin);
  });

  it('starts over with EX-12 when the use case still finds it too simple', async () => {
    mockServices.current = fakeServices({
      enrollPin: jest.fn(async () => ({ kind: 'too-simple' as const })),
    });
    const { result } = await renderHook(() => usePinSetup());
    await createAndConfirm(result, '4831');
    expect(result.current.message).toBe(
      'El PIN es muy simple (por ejemplo 1111 o 1234). Elija otro.',
    );
    expect(result.current.step).toBe('create');
    expect(useAuthStore.getState().status).toBe('locked');
  });

  it('reports a storage failure and lets the user try again', async () => {
    mockServices.current = fakeServices({
      enrollPin: jest.fn(async () => {
        throw createAppError('storage', 'keychain');
      }),
    });
    const { result } = await renderHook(() => usePinSetup());
    await createAndConfirm(result, '4831');
    expect(result.current.message).toMatch(/almacenamiento seguro/);
    expect(result.current.isSaving).toBe(false);
    expect(result.current.step).toBe('create');
  });
});

describe('usePinUnlock', () => {
  it.each(['1234', '1111'])(
    'does not apply the simple PIN rule when unlocking with %s',
    async (pin) => {
      const { result } = await renderHook(() => usePinUnlock());
      await type(result, pin);
      expect(mockServices.current.unlockWithPin).toHaveBeenCalledWith(pin);
      expect(result.current.message).toBeNull();
      expect(useAuthStore.getState().status).toBe('authenticated');
    },
  );

  it('unlocks on the fourth digit', async () => {
    const { result } = await renderHook(() => usePinUnlock());
    await type(result, '4831');
    expect(mockServices.current.unlockWithPin).toHaveBeenCalledWith('4831');
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it.each([
    [9, 'PIN incorrecto. Le quedan 9 intentos.'],
    [1, 'PIN incorrecto. Le queda 1 intento.'],
  ])('shows %i remaining attempts', async (remaining, message) => {
    mockServices.current = fakeServices({
      unlockWithPin: jest.fn(async () => ({
        kind: 'wrong' as const,
        remainingAttempts: remaining,
      })),
    });
    const { result } = await renderHook(() => usePinUnlock());
    await type(result, '0000');
    expect(result.current.message).toBe(message);
    expect(result.current.isWrongPin).toBe(true);
    expect(result.current.remainingAttempts).toBe(remaining);
    expect(useAuthStore.getState().status).toBe('locked');
  });

  it('clears the wrong PIN mark when the next attempt is checked', async () => {
    const unlockWithPin = jest
      .fn()
      .mockResolvedValueOnce({ kind: 'wrong' as const, remainingAttempts: 9 })
      .mockResolvedValueOnce({ kind: 'unlocked' as const });
    mockServices.current = fakeServices({ unlockWithPin });
    const { result } = await renderHook(() => usePinUnlock());
    await type(result, '0000');
    expect(result.current.isWrongPin).toBe(true);
    await type(result, '4831');
    expect(result.current.isWrongPin).toBe(false);
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it('opens the login to reset the PIN when it gets blocked', async () => {
    mockServices.current = fakeServices({
      unlockWithPin: jest.fn(async () => ({ kind: 'blocked' as const })),
    });
    const { result } = await renderHook(() => usePinUnlock());
    await type(result, '0000');
    expect(useAuthStore.getState()).toMatchObject({
      status: 'unauthenticated',
      login: { reason: 'pin-blocked' },
    });
  });

  it('opens the email sign in with the pin-expired reason to create a new PIN', async () => {
    mockServices.current = fakeServices({
      unlockWithPin: jest.fn(async () => ({ kind: 'pin-expired' as const })),
    });
    const { result } = await renderHook(() => usePinUnlock());
    await type(result, '4831');
    expect(useAuthStore.getState()).toMatchObject({
      status: 'unauthenticated',
      login: { reason: 'pin-expired' },
    });
    expect(result.current.message).toBeNull();
  });

  it('asks for credentials with connection when the offline window expired', async () => {
    mockServices.current = fakeServices({
      unlockWithPin: jest.fn(async () => ({ kind: 'offline-expired' as const })),
    });
    const { result } = await renderHook(() => usePinUnlock());
    await type(result, '4831');
    expect(useAuthStore.getState().login).toEqual({
      reason: 'offline-expired',
      fromPin: false,
    });
  });

  it('opens the PIN reset when the device has no PIN for this user', async () => {
    mockServices.current = fakeServices({
      unlockWithPin: jest.fn(async () => ({ kind: 'not-enrolled' as const })),
    });
    const { result } = await renderHook(() => usePinUnlock());
    await type(result, '4831');
    expect(useAuthStore.getState()).toMatchObject({
      status: 'unauthenticated',
      login: { reason: null, fromPin: false },
    });
  });

  it('reports storage failures on the PIN screen', async () => {
    mockServices.current = fakeServices({
      unlockWithPin: jest.fn(async () => {
        throw createAppError('storage', 'keychain');
      }),
    });
    const { result } = await renderHook(() => usePinUnlock());
    await type(result, '4831');
    expect(result.current.message).toMatch(/almacenamiento seguro/);
  });

  it('takes the email shortcut keeping the PIN when online', async () => {
    const { result } = await renderHook(() => usePinUnlock());
    await act(async () => result.current.useEmail());
    expect(useAuthStore.getState()).toMatchObject({
      status: 'unauthenticated',
      login: { reason: null, fromPin: true },
    });
    expect(mockServices.current.unlockWithPin).not.toHaveBeenCalled();
  });

  it('stays on the PIN screen with the network message when offline', async () => {
    mockOffline.current = true;
    const { result } = await renderHook(() => usePinUnlock());
    await act(async () => result.current.useEmail());
    expect(result.current.message).toBe('No hay conexión a internet.');
    expect(useAuthStore.getState().status).toBe('locked');
  });
});
