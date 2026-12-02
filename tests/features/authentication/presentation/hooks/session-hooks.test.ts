/**
 * Tests for the sign out hook (with pending-work confirmation) and the lock
 * after background (enabled here; disabled by the current policy).
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { createAppError } from '../../../../../src/core/errors/app-error';
import type { AuthServices } from '../../../../../src/features/authentication/infrastructure/auth-services';
import { useAuthStore } from '../../../../../src/features/authentication/presentation/auth-store';
import { useBackgroundLock } from '../../../../../src/features/authentication/presentation/hooks/use-background-lock';
import { useLogout } from '../../../../../src/features/authentication/presentation/hooks/use-logout';
import { useSessionSync } from '../../../../../src/features/authentication/presentation/hooks/use-session-sync';
import { fakeServices } from '../../../../support/fake-services';
import { USER } from '../../../../support/fakes';

const mockServices: { current: AuthServices } = { current: fakeServices() };
const mockGetAuthServices = jest.fn(() => mockServices.current);

jest.mock('../../../../../src/features/authentication/infrastructure/auth-services', () => ({
  getAuthServices: () => mockGetAuthServices(),
}));

beforeEach(() => {
  mockServices.current = fakeServices();
  useAuthStore.setState({ status: 'authenticated', user: USER, syncStatus: 'reauth-required' });
});

describe('useLogout', () => {
  it('signs out and resets the session state', async () => {
    const confirm = jest.fn(async () => true);
    const { result } = await renderHook(() => useLogout(confirm));
    await act(async () => result.current.logout());
    expect(confirm).not.toHaveBeenCalled();
    expect(useAuthStore.getState()).toMatchObject({
      status: 'unauthenticated',
      user: null,
      syncStatus: 'sync-ok',
    });
  });

  it('asks before erasing pending work and stays when the user declines', async () => {
    mockServices.current = fakeServices({
      signOut: jest.fn(async () => ({ kind: 'pending-sync' as const, pendingItems: 2 })),
    });
    const confirm = jest.fn(async () => false);
    const { result } = await renderHook(() => useLogout(confirm));
    await act(async () => result.current.logout());
    expect(confirm).toHaveBeenCalledWith(2);
    expect(mockServices.current.signOut).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it('forces the sign out when the user accepts losing pending work', async () => {
    const signOut = jest
      .fn<ReturnType<AuthServices['signOut']>, Parameters<AuthServices['signOut']>>()
      .mockResolvedValueOnce({ kind: 'pending-sync', pendingItems: 2 })
      .mockResolvedValueOnce({ kind: 'signed-out', revocation: Promise.resolve() });
    mockServices.current = fakeServices({ signOut });
    const { result } = await renderHook(() => useLogout(async () => true));
    await act(async () => result.current.logout());
    expect(signOut).toHaveBeenLastCalledWith({ force: true });
    expect(useAuthStore.getState().status).toBe('unauthenticated');
  });
});

describe('useLogout failures', () => {
  it('keeps the session and explains it when the device cannot erase it', async () => {
    mockServices.current = fakeServices({
      signOut: jest.fn(async () => {
        throw createAppError('storage', 'keychain');
      }),
    });
    const { result } = await renderHook(() => useLogout(async () => true));
    await act(async () => result.current.logout());
    expect(result.current.errorMessage).toBe(
      'No fue posible cerrar la sesión en este dispositivo. Su sesión sigue abierta; intente de nuevo.',
    );
    expect(result.current.isSigningOut).toBe(false);
    expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', user: USER });
  });

  it('clears the error on the next successful attempt', async () => {
    const signOut = jest
      .fn<ReturnType<AuthServices['signOut']>, Parameters<AuthServices['signOut']>>()
      .mockRejectedValueOnce(createAppError('storage', 'keychain'))
      .mockResolvedValueOnce({ kind: 'signed-out', revocation: Promise.resolve() });
    mockServices.current = fakeServices({ signOut });
    const { result } = await renderHook(() => useLogout(async () => true));
    await act(async () => result.current.logout());
    await act(async () => result.current.logout());
    expect(result.current.errorMessage).toBeNull();
    expect(useAuthStore.getState().status).toBe('unauthenticated');
  });
});

describe('useSessionSync', () => {
  it('renews the session with the current sync status on each trigger and stops on unmount', async () => {
    let trigger: (reason: 'network-restored' | 'app-foreground') => Promise<unknown> = async () =>
      undefined;
    const unsubscribe = jest.fn();
    mockServices.current = fakeServices({
      onSyncTrigger: jest.fn((task) => {
        trigger = task;
        return unsubscribe;
      }),
    });
    useAuthStore.setState({ syncStatus: 'reauth-required' });
    const { unmount } = await renderHook(() => useSessionSync());
    await act(async () => {
      await trigger('network-restored');
    });
    expect(mockServices.current.syncSession).toHaveBeenCalledWith('reauth-required');
    // La cola sale después de renovar la sesión, en el mismo disparo.
    expect(mockServices.current.syncOutbox).toHaveBeenCalledTimes(1);
    expect(jest.mocked(mockServices.current.syncSession).mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(mockServices.current.syncOutbox).mock.invocationCallOrder[0] ?? 0,
    );
    await unmount();
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('does nothing when the configuration is invalid', async () => {
    mockGetAuthServices.mockImplementationOnce(() => {
      throw new Error('Missing environment variable EXPO_PUBLIC_APP_ENV');
    });
    await expect(renderHook(() => useSessionSync())).resolves.toBeDefined();
  });
});

describe('useBackgroundLock', () => {
  let emit: (state: AppStateStatus) => void = () => undefined;
  const remove = jest.fn();

  beforeEach(() => {
    remove.mockClear();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      emit = listener;
      return { remove };
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('does not even listen while the policy is disabled (null)', async () => {
    await renderHook(() => useBackgroundLock(null));
    expect(AppState.addEventListener).not.toHaveBeenCalled();
  });

  it('locks again after the configured time in background', async () => {
    let clock = 0;
    const { unmount } = await renderHook(() => useBackgroundLock(1_000, () => clock));
    await act(async () => emit('background'));
    clock = 1_000;
    await act(async () => emit('active'));
    expect(useAuthStore.getState().status).toBe('locked');
    await unmount();
    expect(remove).toHaveBeenCalled();
  });

  it('stays unlocked when it comes back before the configured time', async () => {
    let clock = 0;
    await renderHook(() => useBackgroundLock(1_000, () => clock));
    await act(async () => emit('background'));
    clock = 999;
    await act(async () => emit('active'));
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it('ignores inactive transitions and only locks an authenticated app', async () => {
    let clock = 0;
    useAuthStore.setState({ status: 'pin-setup' });
    await renderHook(() => useBackgroundLock(1_000, () => clock));
    await act(async () => emit('inactive'));
    await act(async () => emit('background'));
    clock = 5_000;
    await act(async () => emit('active'));
    expect(useAuthStore.getState().status).toBe('pin-setup');
  });
});
