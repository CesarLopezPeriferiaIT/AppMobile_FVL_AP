/**
 * Tests for the startup hook: first screen, stored user, later sync events and the
 * misconfigured state.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { act, renderHook, waitFor } from '@testing-library/react-native';

import { loadEnvironment } from '../../../../../src/core/config/environment';
import { createSyncStatusChannel } from '../../../../../src/features/authentication/application/sync-status-channel';
import type { AuthServices } from '../../../../../src/features/authentication/infrastructure/auth-services';
import { useAuthStore } from '../../../../../src/features/authentication/presentation/auth-store';
import { useAuthBootstrap } from '../../../../../src/features/authentication/presentation/hooks/use-auth-bootstrap';
import { USER } from '../../../../support/fakes';
import { fakeServices } from '../../../../support/fake-services';

const mockGetAuthServices = jest.fn<AuthServices, []>();

jest.mock('../../../../../src/features/authentication/infrastructure/auth-services', () => ({
  getAuthServices: () => mockGetAuthServices(),
}));

const throwConfigurationError = (): never => {
  loadEnvironment({ EXPO_PUBLIC_APP_ENV: 'dev' });
  throw new Error('loadEnvironment should have thrown');
};

beforeEach(() => {
  mockGetAuthServices.mockReset();
  useAuthStore.setState({
    status: 'checking',
    syncStatus: 'sync-ok',
    user: null,
    misconfiguredVariable: null,
  });
});

describe('useAuthBootstrap', () => {
  it('starts locked with the stored user and then publishes the sync status', async () => {
    mockGetAuthServices.mockReturnValue(
      fakeServices({
        bootstrap: async () => ({ status: 'locked', user: USER }),
        checkSync: async () => 'reauth-required',
      }),
    );
    await renderHook(() => useAuthBootstrap());
    await waitFor(() => expect(useAuthStore.getState().syncStatus).toBe('reauth-required'));
    expect(useAuthStore.getState()).toMatchObject({
      status: 'locked',
      user: USER,
    });
  });

  it('registers the installation in the background after the launch decision', async () => {
    const order: string[] = [];
    const ensureInstallation = jest.fn(async () => {
      order.push('ensure');
    });
    mockGetAuthServices.mockReturnValue(
      fakeServices({
        bootstrap: async () => {
          order.push('bootstrap');
          return { status: 'unauthenticated', user: null };
        },
        ensureInstallation,
      }),
    );
    await renderHook(() => useAuthBootstrap());
    await waitFor(() => expect(ensureInstallation).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['bootstrap', 'ensure']);
  });

  it('does not block nor fail the launch when registering fails without network', async () => {
    mockGetAuthServices.mockReturnValue(
      fakeServices({
        bootstrap: async () => ({ status: 'unauthenticated', user: null }),
        ensureInstallation: jest.fn(async () => {
          throw new Error('no network');
        }),
      }),
    );
    await renderHook(() => useAuthBootstrap());
    await waitFor(() => expect(useAuthStore.getState().status).toBe('unauthenticated'));
  });

  it('keeps forwarding sync changes reported later by the network layer', async () => {
    const channel = createSyncStatusChannel();
    mockGetAuthServices.mockReturnValue(
      fakeServices({
        bootstrap: async () => ({ status: 'locked', user: USER }),
        subscribeSyncStatus: channel.subscribe,
      }),
    );
    const { unmount } = await renderHook(() => useAuthBootstrap());
    await waitFor(() => expect(useAuthStore.getState().status).toBe('locked'));
    await act(async () => channel.publish('reauth-required'));
    expect(useAuthStore.getState().syncStatus).toBe('reauth-required');
    await unmount();
    channel.publish('sync-ok');
    expect(useAuthStore.getState().syncStatus).toBe('reauth-required');
  });

  it('opens the email sign in with the session-invalid reason when the session is closed', async () => {
    const channel = createSyncStatusChannel();
    mockGetAuthServices.mockReturnValue(
      fakeServices({
        bootstrap: async () => ({ status: 'locked', user: USER }),
        subscribeSyncStatus: channel.subscribe,
      }),
    );
    await renderHook(() => useAuthBootstrap());
    await waitFor(() => expect(useAuthStore.getState().status).toBe('locked'));
    await act(async () => channel.publish('session-closed'));
    expect(useAuthStore.getState()).toMatchObject({
      status: 'unauthenticated',
      login: { reason: 'session-invalid' },
    });
  });

  it('publishes unauthenticated without checking the server when nothing is enrolled', async () => {
    const services = fakeServices();
    mockGetAuthServices.mockReturnValue(services);
    await renderHook(() => useAuthBootstrap());
    await waitFor(() => expect(useAuthStore.getState().status).toBe('unauthenticated'));
    expect(services.checkSync).not.toHaveBeenCalled();
  });

  it('marks reauth-required when the server check throws', async () => {
    mockGetAuthServices.mockReturnValue(
      fakeServices({
        bootstrap: async () => ({ status: 'locked', user: USER }),
        checkSync: async () => {
          throw new Error('keychain unavailable');
        },
      }),
    );
    await renderHook(() => useAuthBootstrap());
    await waitFor(() => expect(useAuthStore.getState().syncStatus).toBe('reauth-required'));
    expect(useAuthStore.getState().status).toBe('locked');
  });

  it('publishes unauthenticated when reading the device fails', async () => {
    mockGetAuthServices.mockReturnValue(
      fakeServices({
        bootstrap: async () => {
          throw new Error('keychain unavailable');
        },
      }),
    );
    await renderHook(() => useAuthBootstrap());
    await waitFor(() => expect(useAuthStore.getState().status).toBe('unauthenticated'));
  });

  it('publishes misconfigured with the variable name when the configuration is invalid', async () => {
    mockGetAuthServices.mockImplementation(throwConfigurationError);
    await renderHook(() => useAuthBootstrap());
    await waitFor(() => expect(useAuthStore.getState().status).toBe('misconfigured'));
    expect(useAuthStore.getState().misconfiguredVariable).toBe('EXPO_PUBLIC_API_HOST');
  });
});
