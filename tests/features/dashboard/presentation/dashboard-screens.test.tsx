/**
 * Render tests for the main menu: home tab, "Próximamente" notice, bottom tabs and logout.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { router } from 'expo-router';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import {
  DashboardTabs,
  GuideScreen,
  HomeScreen,
  InformationScreen,
} from '../../../../src/features/dashboard';
import type { AuthServices } from '../../../../src/features/authentication/infrastructure/auth-services';
import { useAuthStore } from '../../../../src/features/authentication/presentation/auth-store';
import { createOutboxStatusChannel } from '../../../../src/features/offline/application/outbox-status-channel';
import { fakeServices } from '../../../support/fake-services';
import { USER } from '../../../support/fakes';

const mockServices: { current: AuthServices } = { current: fakeServices() };

jest.mock('../../../../src/features/authentication/infrastructure/auth-services', () => ({
  getAuthServices: () => mockServices.current,
}));

const mockChannel = createOutboxStatusChannel();

jest.mock('../../../../src/features/offline/infrastructure/offline-services', () => ({
  getOfflineServices: () => ({
    currentStatus: mockChannel.current,
    subscribeStatus: mockChannel.subscribe,
    refreshStatus: async () => mockChannel.current(),
  }),
}));

jest.setTimeout(20_000);

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

const renderScreen = (element: ReactElement) =>
  render(<SafeAreaProvider initialMetrics={METRICS}>{element}</SafeAreaProvider>);

beforeEach(() => {
  mockServices.current = fakeServices();
  mockChannel.publish({ pending: 0, sending: 0, failed: 0, isSyncing: false });
  useAuthStore.setState({ status: 'authenticated', syncStatus: 'sync-ok', user: USER });
});

describe('HomeScreen', () => {
  it('shows the title, the emergency texts and both buttons', async () => {
    await renderScreen(<HomeScreen />);
    expect(screen.getByText('Atención de Parto App')).toBeTruthy();
    expect(screen.getByLabelText('Atención de Parto')).toBeTruthy();
    expect(screen.getByText('¿Necesita ayuda de emergencia?')).toBeTruthy();
    expect(screen.getByText('Solo oprime el botón')).toBeTruthy();
    expect(screen.getByText('Emergencia Hemorragia Anteparto')).toBeTruthy();
    expect(screen.getByText('Emergencia Prolapso de Cordón')).toBeTruthy();
    expect(screen.getByLabelText('Nuevo paciente')).toBeTruthy();
    expect(screen.getByText('Nuevo Paciente')).toBeTruthy();
  });

  it.each([
    'Botón de emergencia, Emergencia Hemorragia Anteparto',
    'Botón de emergencia, Emergencia Prolapso de Cordón',
  ])('shows a brief "Próximamente" notice when pressing %s', async (label) => {
    await renderScreen(<HomeScreen />);
    expect(screen.queryByText('Próximamente')).toBeNull();
    await fireEvent.press(screen.getByLabelText(label));
    expect(screen.getByText('Próximamente')).toBeTruthy();
  });

  it('opens the new AP visit from the existing patient entry', async () => {
    const push = jest.spyOn(router, 'push').mockImplementation(() => undefined);
    try {
      await renderScreen(<HomeScreen />);
      await fireEvent.press(screen.getByLabelText('Nuevo paciente'));
      expect(push).toHaveBeenCalledWith('/atencion-parto/new');
    } finally {
      push.mockRestore();
    }
  });

  it('keeps nothing of the previous dashboard', async () => {
    await renderScreen(<HomeScreen />);
    expect(screen.queryByText(/^Hola/)).toBeNull();
    expect(screen.queryByText(USER.email)).toBeNull();
    expect(screen.queryByText('Historial de visitas')).toBeNull();
    expect(screen.queryByText('Terapias específicas')).toBeNull();
    expect(screen.queryByLabelText('Cerrar sesión')).toBeNull();
  });

  it('still shows the reauthentication notice when the session needs it', async () => {
    useAuthStore.setState({ syncStatus: 'reauth-required' });
    await renderScreen(<HomeScreen />);
    expect(
      screen.getByText('Su sesión venció. Ingrese con su correo para continuar.'),
    ).toBeTruthy();
  });
});

describe('Guide and information tabs', () => {
  it('shows "Próximamente" in the guide', async () => {
    await renderScreen(<GuideScreen />);
    expect(screen.getByText('Guía')).toBeTruthy();
    expect(screen.getByText('Próximamente')).toBeTruthy();
  });

  it('signs out from the information tab with the existing logic', async () => {
    await renderScreen(<InformationScreen />);
    expect(screen.getByText('Próximamente')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Cerrar sesión'));
    await waitFor(() => expect(mockServices.current.signOut).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(useAuthStore.getState().status).toBe('unauthenticated'));
  });
});

describe('DashboardTabs', () => {
  const routes = {
    'dashboard/_layout': DashboardTabs,
    'dashboard/index': HomeScreen,
    'dashboard/guia': GuideScreen,
    'dashboard/informacion': InformationScreen,
  };

  it('has the three tabs and opens home first', async () => {
    await renderRouter(routes, { initialUrl: '/dashboard' });
    for (const tab of ['Inicio', 'Guía', 'Información']) {
      expect(screen.getByLabelText(tab)).toBeTruthy();
    }
    expect(screen.getByText('Atención de Parto App')).toBeTruthy();
  });

  it('moves to the information tab and shows the logout there', async () => {
    await renderRouter(routes, { initialUrl: '/dashboard' });
    await fireEvent.press(screen.getByLabelText('Información'));
    expect(screen.getByLabelText('Cerrar sesión')).toBeTruthy();
    expect(screen).toHavePathname('/dashboard/informacion');
  });
});
