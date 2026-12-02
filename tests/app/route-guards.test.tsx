/**
 * Route guards of app/_layout.tsx: each session status reaches only its own screens, even
 * when opened by URL.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { act, fireEvent } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';

import RootLayout from '../../app/_layout';
import Index from '../../app';
import type { AuthStatus } from '../../src/features/authentication/domain/auth-types';
import type { AuthServices } from '../../src/features/authentication/infrastructure/auth-services';
import { useAuthStore } from '../../src/features/authentication/presentation/auth-store';
import { resetLaunchScreen } from '../../src/features/authentication/presentation/hooks/use-minimum-delay';
import { PinSetupScreen } from '../../src/features/authentication/presentation/screens/pin-setup-screen';
import {
  DashboardTabs,
  GuideScreen,
  HomeScreen,
  InformationScreen,
} from '../../src/features/dashboard';
import { createOutboxStatusChannel } from '../../src/features/offline/application/outbox-status-channel';
import { fakeServices } from '../support/fake-services';
import { USER } from '../support/fakes';

const mockServices: { current: AuthServices } = { current: fakeServices() };

jest.mock('../../src/features/authentication/infrastructure/auth-services', () => ({
  getAuthServices: () => mockServices.current,
}));

const mockChannel = createOutboxStatusChannel();

// El menú real muestra el estado de la cola; aquí basta un canal en memoria sin pendientes.
jest.mock('../../src/features/offline/infrastructure/offline-services', () => ({
  getOfflineServices: () => ({
    currentStatus: mockChannel.current,
    subscribeStatus: mockChannel.subscribe,
    refreshStatus: async () => mockChannel.current(),
  }),
}));

// El indicador de red tiene sus propias pruebas; aquí el módulo nativo de jest-expo no emite eventos.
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
  'register/index': stub('pantalla:register'),
  'email-code/index': stub('pantalla:email-code'),
  'pin/index': stub('pantalla:pin'),
  'pin-setup/index': stub('pantalla:pin-setup'),
  'misconfigured/index': stub('pantalla:misconfigured'),
};

const boot = async (status: 'locked' | 'unauthenticated', initialUrl: string) => {
  mockServices.current = fakeServices({
    bootstrap: jest.fn(async () => ({ status, user: status === 'locked' ? USER : null })),
  });
  await renderRouter(ROUTES, { initialUrl });
  await act(async () => undefined);
};

const visibleScreens = (): string[] =>
  [
    'dashboard',
    'email-sign-in',
    'register',
    'email-code',
    'pin',
    'pin-setup',
    'misconfigured',
  ].filter((name) => screen.queryByText(`pantalla:${name}`) !== null);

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

describe('route guards', () => {
  it.each([
    '/dashboard',
    '/email-sign-in',
    '/register',
    '/email-code',
    '/pin-setup',
    '/misconfigured',
    '/',
  ])('shows only the PIN screen while locked, even when opening %s', async (url) => {
    await boot('locked', url);
    expect(useAuthStore.getState().status).toBe('locked');
    expect(visibleScreens()).toEqual(['pin']);
  });

  it('shows the email sign in when nothing is enrolled', async () => {
    await boot('unauthenticated', '/dashboard');
    expect(visibleScreens()).toEqual(['email-sign-in']);
  });

  it('navigates from the email sign in to the code screen while unauthenticated', async () => {
    await boot('unauthenticated', '/');
    await act(async () => router.push('/email-code'));
    expect(screen).toHavePathname('/email-code');
    expect(screen.getByText('pantalla:email-code')).toBeTruthy();
  });

  it('navigates from the email sign in to the registration while unauthenticated', async () => {
    await boot('unauthenticated', '/');
    await act(async () => router.push('/register'));
    expect(screen).toHavePathname('/register');
    expect(screen.getByText('pantalla:register')).toBeTruthy();
  });

  it('leaves the code screen once authenticated', async () => {
    await boot('unauthenticated', '/');
    await act(async () => router.push('/email-code'));
    await act(async () => useAuthStore.setState({ status: 'authenticated', user: USER }));
    expect(visibleScreens()).toEqual(['dashboard']);
  });

  it.each<[AuthStatus, string]>([
    ['authenticated', 'dashboard'],
    ['pin-setup', 'pin-setup'],
    ['unauthenticated', 'email-sign-in'],
  ])('moves to the single screen of %s when the status changes', async (status, expected) => {
    await boot('locked', '/');
    await act(async () => useAuthStore.setState({ status }));
    expect(visibleScreens()).toEqual([expected]);
  });

  it('reaches the main menu after saving the PIN on the real setup screen', async () => {
    // Arranque sin nada enrolado (login) y luego el login exitoso que pide crear el PIN.
    mockServices.current = fakeServices();
    await renderRouter(
      {
        ...ROUTES,
        'pin-setup/index': PinSetupScreen,
        'dashboard/_layout': DashboardTabs,
        'dashboard/index': HomeScreen,
        'dashboard/guia': GuideScreen,
        'dashboard/informacion': InformationScreen,
      },
      { initialUrl: '/' },
    );
    await act(async () => undefined);
    await act(async () => useAuthStore.setState({ status: 'pin-setup', user: USER }));
    expect(screen.getByText('Crea tu PIN')).toBeTruthy();
    for (const digit of '4831') {
      await fireEvent.press(screen.getByLabelText(`Dígito ${digit}`));
    }
    expect(screen.getByText('Confirma tu PIN')).toBeTruthy();
    expect(screen.queryByText('Atención de Parto App')).toBeNull();
    for (const digit of '4831') {
      await fireEvent.press(screen.getByLabelText(`Dígito ${digit}`));
    }
    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(screen.getByText('Atención de Parto App')).toBeTruthy();
    expect(screen.getByLabelText('Inicio')).toBeTruthy();
    expect(screen).toHavePathname('/dashboard');
  });
});
