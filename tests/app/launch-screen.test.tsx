/**
 * Launch screen: brand content, minimum visible time, redirect to the route of the resolved
 * status and native splash hand-over.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';
import * as SplashScreen from 'expo-splash-screen';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import RootLayout from '../../app/_layout';
import { brand } from '../../src/core/theme';
import Index from '../../app';
import type { BootstrapState } from '../../src/features/authentication/application/bootstrap-session';
import type { AuthServices } from '../../src/features/authentication/infrastructure/auth-services';
import { useAuthStore } from '../../src/features/authentication/presentation/auth-store';
import { LaunchScreen } from '../../src/features/authentication/presentation/screens/launch-screen';
import {
  resetLaunchScreen,
  useMinimumDelay,
} from '../../src/features/authentication/presentation/hooks/use-minimum-delay';
import { fakeServices } from '../support/fake-services';
import { USER } from '../support/fakes';

const MINIMUM_MS = brand.splashMinDurationMs;

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

const mockServices: { current: AuthServices } = { current: fakeServices() };

jest.mock('../../src/features/authentication/infrastructure/auth-services', () => ({
  getAuthServices: () => mockServices.current,
}));

jest.mock('../../src/shared/hooks/use-is-offline', () => ({ useIsOffline: () => false }));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.2.3' } },
}));

jest.mock('expo-splash-screen', () => ({
  ...jest.requireActual('expo-splash-screen'),
  preventAutoHideAsync: jest.fn(async () => true),
  hideAsync: jest.fn(async () => undefined),
}));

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

// renderRouter activa temporizadores falsos: el tiempo se avanza a mano.
const wait = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

const isLaunchVisible = (): boolean => screen.queryByText('Atención de Parto App') !== null;

const deferredBootstrap = () => {
  let resolve: (state: BootstrapState) => void = () => undefined;
  const promise = new Promise<BootstrapState>((done) => {
    resolve = done;
  });
  return { bootstrap: jest.fn(() => promise), resolve };
};

afterEach(() => jest.useRealTimers());

beforeEach(() => {
  // Cada prueba es un arranque en frío nuevo.
  resetLaunchScreen();
  useAuthStore.setState({
    status: 'checking',
    syncStatus: 'sync-ok',
    user: null,
    login: { reason: null },
  });
});

describe('LaunchScreen', () => {
  it('shows the logos, the version, the title and the app icon, without buttons', async () => {
    await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <LaunchScreen />
      </SafeAreaProvider>,
    );
    expect(screen.getByText('Atención de Parto App')).toBeTruthy();
    expect(screen.getByText('Versión 1.2.3 (Beta)')).toBeTruthy();
    expect(screen.getByLabelText('Atención de Parto')).toBeTruthy();
    expect(screen.getByLabelText('Hospital Padrino')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('hides the native splash once it is laid out', async () => {
    await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <LaunchScreen />
      </SafeAreaProvider>,
    );
    await fireEvent(screen.getByLabelText('Atención de Parto App, cargando'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } },
    });
    expect(SplashScreen.hideAsync).toHaveBeenCalled();
  });
});

describe('launch gate', () => {
  it('keeps the native splash from hiding by itself when the app loads', () => {
    expect(SplashScreen.preventAutoHideAsync).toHaveBeenCalled();
  });

  it('shows the launch screen while the status is checking', async () => {
    const pending = deferredBootstrap();
    mockServices.current = fakeServices({ bootstrap: pending.bootstrap });
    await renderRouter(ROUTES, { initialUrl: '/' });
    await wait(MINIMUM_MS * 2);
    expect(useAuthStore.getState().status).toBe('checking');
    expect(isLaunchVisible()).toBe(true);
    expect(screen.queryByText(/^pantalla:/)).toBeNull();
  });

  it('waits for the minimum when the status resolves earlier', async () => {
    mockServices.current = fakeServices();
    await renderRouter(ROUTES, { initialUrl: '/' });
    await act(async () => undefined);
    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(isLaunchVisible()).toBe(true);
    await wait(MINIMUM_MS - 1);
    expect(isLaunchVisible()).toBe(true);
    await wait(1);
    expect(isLaunchVisible()).toBe(false);
    expect(screen.getByText('pantalla:email-sign-in')).toBeTruthy();
  });

  it('adds no extra wait when the status resolves after the minimum', async () => {
    const pending = deferredBootstrap();
    mockServices.current = fakeServices({ bootstrap: pending.bootstrap });
    await renderRouter(ROUTES, { initialUrl: '/' });
    await wait(MINIMUM_MS + 500);
    expect(isLaunchVisible()).toBe(true);
    await act(async () => pending.resolve({ status: 'locked', user: USER }));
    expect(screen.getByText('pantalla:pin')).toBeTruthy();
  });

  it.each<['locked' | 'unauthenticated', string]>([
    ['locked', 'pantalla:pin'],
    ['unauthenticated', 'pantalla:email-sign-in'],
  ])('then redirects a %s start with the existing rules', async (status, expected) => {
    mockServices.current = fakeServices({
      bootstrap: jest.fn(async () => ({ status, user: status === 'locked' ? USER : null })),
    });
    await renderRouter(ROUTES, { initialUrl: '/' });
    await wait(MINIMUM_MS);
    expect(screen.getByText(expected)).toBeTruthy();
  });

  it('redirects to the main menu when the session is already authenticated', async () => {
    const pending = deferredBootstrap();
    mockServices.current = fakeServices({ bootstrap: pending.bootstrap });
    await renderRouter(ROUTES, { initialUrl: '/' });
    await act(async () => useAuthStore.setState({ status: 'authenticated', user: USER }));
    await wait(MINIMUM_MS);
    expect(screen.getByText('pantalla:dashboard')).toBeTruthy();
  });
});

describe('after the cold start', () => {
  const launchInto = async (status: 'locked' | 'unauthenticated') => {
    mockServices.current = fakeServices({
      bootstrap: jest.fn(async () => ({ status, user: status === 'locked' ? USER : null })),
    });
    await renderRouter(ROUTES, { initialUrl: '/' });
    await wait(MINIMUM_MS);
    expect(isLaunchVisible()).toBe(false);
  };

  it('does not show it again when the status goes back to checking', async () => {
    await launchInto('locked');
    await act(async () => useAuthStore.setState({ status: 'checking' }));
    expect(isLaunchVisible()).toBe(false);
    expect(screen.getByLabelText('Cargando sesión')).toBeTruthy();
  });

  it('goes sign in → PIN creation → main menu without it', async () => {
    await launchInto('unauthenticated');
    expect(screen.getByText('pantalla:email-sign-in')).toBeTruthy();
    await act(async () => useAuthStore.setState({ status: 'pin-setup', user: USER }));
    expect(isLaunchVisible()).toBe(false);
    expect(screen.getByText('pantalla:pin-setup')).toBeTruthy();
    await act(async () => useAuthStore.setState({ status: 'authenticated' }));
    expect(isLaunchVisible()).toBe(false);
    expect(screen.getByText('pantalla:dashboard')).toBeTruthy();
  });

  it('goes from the PIN to the main menu without it', async () => {
    await launchInto('locked');
    await act(async () => useAuthStore.setState({ status: 'authenticated' }));
    expect(isLaunchVisible()).toBe(false);
    expect(screen.getByText('pantalla:dashboard')).toBeTruthy();
  });

  it('goes straight to the sign in after signing out or switching user', async () => {
    await launchInto('locked');
    await act(async () => useAuthStore.setState({ status: 'authenticated' }));
    await act(async () => useAuthStore.getState().resetSession());
    expect(isLaunchVisible()).toBe(false);
    expect(screen.getByText('pantalla:email-sign-in')).toBeTruthy();
  });

  it('locks back to the PIN without it when returning from the background', async () => {
    await launchInto('locked');
    await act(async () => useAuthStore.setState({ status: 'authenticated' }));
    // Es lo que hace useBackgroundLock al volver a primer plano pasado el tiempo de bloqueo.
    await act(async () => useAuthStore.getState().setStatus('locked'));
    expect(isLaunchVisible()).toBe(false);
    expect(screen.getByText('pantalla:pin')).toBeTruthy();
  });
});

describe('useMinimumDelay', () => {
  afterEach(() => jest.useRealTimers());

  it('turns true only after the given time', async () => {
    jest.useFakeTimers();
    const { result } = await renderHook(() => useMinimumDelay(1500));
    expect(result.current).toBe(false);
    await act(async () => jest.advanceTimersByTime(1499));
    expect(result.current).toBe(false);
    await act(async () => jest.advanceTimersByTime(1));
    expect(result.current).toBe(true);
  });

  it('is already true without a minimum', async () => {
    const { result } = await renderHook(() => useMinimumDelay(0));
    expect(result.current).toBe(true);
  });
});
