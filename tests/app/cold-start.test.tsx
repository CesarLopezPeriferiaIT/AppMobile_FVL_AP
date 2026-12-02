/**
 * Cold start with the real services and routes: once a PIN is saved, reopening the app
 * shows the PIN screen, online and offline.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { act } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';

import RootLayout from '../../app/_layout';
import Index from '../../app';
import {
  createAuthServices,
  type AuthServices,
} from '../../src/features/authentication/infrastructure/auth-services';
import { useAuthStore } from '../../src/features/authentication/presentation/auth-store';
import { resetLaunchScreen } from '../../src/features/authentication/presentation/hooks/use-minimum-delay';
import { openCodeSession } from '../support/code-session';
import { createFakeMarker, createFakeSecureStorage, fakeHasher } from '../support/fakes';
import { createInMemoryBackend, TEST_ENVIRONMENT } from '../support/in-memory-backend';
import { createTestOffline } from '../support/offline-fakes';

const mockServices: { current: AuthServices | null } = { current: null };

jest.mock('../../src/features/authentication/infrastructure/auth-services', () => {
  const actual = jest.requireActual(
    '../../src/features/authentication/infrastructure/auth-services',
  );
  return { ...actual, getAuthServices: () => mockServices.current };
});

// La espera mínima de la pantalla inicial tiene su propia prueba; aquí se redirige sin esperar.
jest.mock('../../src/core/theme/brand', () => ({
  brand: { ...jest.requireActual('../../src/core/theme/brand').brand, splashMinDurationMs: 0 },
}));

jest.mock('../../src/shared/hooks/use-is-offline', () => ({ useIsOffline: () => false }));

jest.setTimeout(20_000);

const stub = (label: string) => {
  const StubScreen = () => <Text>{label}</Text>;
  return StubScreen;
};

const ROUTES = {
  _layout: RootLayout,
  index: Index,
  'dashboard/index': stub('pantalla:dashboard'),
  'email-sign-in/index': stub('pantalla:email-sign-in'),
  'pin/index': stub('pantalla:pin'),
  'pin-setup/index': stub('pantalla:pin-setup'),
  'misconfigured/index': stub('pantalla:misconfigured'),
};

// Primera sesión: ingreso con código y PIN guardado. Devuelve lo que sobrevive al cerrar la app.
const enrolledDevice = async () => {
  const backend = createInMemoryBackend();
  const storage = createFakeSecureStorage();
  const marker = createFakeMarker();
  const build = () =>
    createAuthServices({
      environment: TEST_ENVIRONMENT,
      offline: createTestOffline({ storage }).services,
      storage,
      now: () => 1_000_000,
      hasher: fakeHasher,
      marker,
      httpAdapter: backend.adapter,
    });
  const first = build();
  await openCodeSession(first);
  await first.enrollPin('4831');
  return { backend, build };
};

const coldStart = async (services: AuthServices) => {
  // El mock de expo-network de jest-expo no devuelve suscripciones con remove(); el disparador
  // de sincronización tiene sus propias pruebas.
  mockServices.current = { ...services, onSyncTrigger: () => () => undefined };
  await renderRouter(ROUTES, { initialUrl: '/' });
  await act(async () => undefined);
};

beforeEach(() => {
  jest.useRealTimers();
  // Cada prueba es un arranque en frío nuevo.
  resetLaunchScreen();
  useAuthStore.setState({
    status: 'checking',
    syncStatus: 'sync-ok',
    user: null,
    login: { reason: null },
  });
});

describe('cold start with a saved PIN', () => {
  it('shows the PIN screen while the server session is valid', async () => {
    const device = await enrolledDevice();
    const services = device.build();
    await coldStart(services);
    expect(screen.getByText('pantalla:pin')).toBeTruthy();
    expect(useAuthStore.getState()).toMatchObject({ status: 'locked', syncStatus: 'sync-ok' });
    expect(await services.unlockWithPin('4831')).toEqual({ kind: 'unlocked' });
  });

  it('shows the PIN screen without connection and the PIN still unlocks', async () => {
    const device = await enrolledDevice();
    for (const url of Object.keys(device.backend.routes)) {
      device.backend.routes[url] = () => ({ status: 0, data: null });
    }
    const services = device.build();
    await coldStart(services);
    expect(screen.getByText('pantalla:pin')).toBeTruthy();
    expect(screen.queryByText('pantalla:email-sign-in')).toBeNull();
    expect(screen.queryByText('pantalla:dashboard')).toBeNull();
    expect(await services.unlockWithPin('4831')).toEqual({ kind: 'unlocked' });
  });
});
