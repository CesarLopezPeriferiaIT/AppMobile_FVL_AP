/**
 * Render tests for the main menu: home tab, bottom tabs, "Próximamente" placeholders and logout.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { router } from 'expo-router';
import type { ReactElement } from 'react';
import { Alert, StyleSheet } from 'react-native';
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

const mockUnsentVisits = jest.fn(async () => 0);
jest.mock('../../../../src/features/atencion-parto/infrastructure/visit-services', () => ({
  countUnsentVisits: () => mockUnsentVisits(),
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
  it('shows the title and the patient and visits buttons', async () => {
    await renderScreen(<HomeScreen />);
    expect(screen.getByText('Atención de Parto App')).toBeTruthy();
    expect(screen.getByLabelText('Atención de Parto')).toBeTruthy();
    expect(screen.getByLabelText('Nuevo paciente')).toBeTruthy();
    expect(screen.getByText('Nuevo Paciente')).toBeTruthy();
    expect(screen.getByTestId('ap-open-visits')).toBeTruthy();
  });

  // CA-HU-01-08: la emergencia no es motivo de ingreso; sus protocolos se abren dentro de la visita.
  it('does not offer emergency buttons on the home screen', async () => {
    await renderScreen(<HomeScreen />);
    expect(screen.queryByText('¿Necesita ayuda de emergencia?')).toBeNull();
    expect(screen.queryByText('Emergencia Hemorragia Anteparto')).toBeNull();
    expect(screen.queryByText('Emergencia Prolapso de Cordón')).toBeNull();
    expect(screen.queryByLabelText(/Botón de emergencia/)).toBeNull();
    expect(screen.queryByText('Próximamente')).toBeNull();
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

describe('signing out with unsent visits', () => {
  const pressSignOut = async (visits: number, answer: 'Cancelar' | 'Cerrar sesión') => {
    mockUnsentVisits.mockResolvedValueOnce(visits);
    const alert = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_title, _message, buttons) =>
        buttons?.find(({ text }) => text === answer)?.onPress?.(),
      );
    await renderScreen(<InformationScreen />);
    await fireEvent.press(screen.getByLabelText('Cerrar sesión'));
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    const [title, message] = alert.mock.calls[0]!;
    alert.mockRestore();
    return { title, message };
  };

  it('keeps the session when the professional cancels, and lets them try again', async () => {
    const { title, message } = await pressSignOut(2, 'Cancelar');
    expect(title).toBe('Hay visitas sin enviar');
    expect(message).toContain('Tienes 2 visitas sin enviar');
    expect(message).toContain('quedarán guardadas en este celular');
    await waitFor(() => expect(screen.getByLabelText('Cerrar sesión')).toBeEnabled());
    expect(mockServices.current.signOut).not.toHaveBeenCalled();
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it('signs out when the professional confirms', async () => {
    const { message } = await pressSignOut(1, 'Cerrar sesión');
    expect(message).toContain('Tienes 1 visita sin enviar');
    await waitFor(() => expect(mockServices.current.signOut).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(useAuthStore.getState().status).toBe('unauthenticated'));
  });

  it('does not trap the professional when the local database cannot be read', async () => {
    mockUnsentVisits.mockRejectedValueOnce(new Error('PARTITION_KEY_UNAVAILABLE'));
    await renderScreen(<InformationScreen />);
    await fireEvent.press(screen.getByLabelText('Cerrar sesión'));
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

  it.each([0, 48])(
    'keeps the tabs above the system buttons of the phone (%i of bottom inset)',
    async (bottom) => {
      const metrics = {
        frame: { x: 0, y: 0, width: 360, height: 800 },
        insets: { top: 24, right: 0, bottom, left: 0 },
      };
      const Layout = () => (
        <SafeAreaProvider initialMetrics={metrics}>
          <DashboardTabs />
        </SafeAreaProvider>
      );
      await renderRouter({ ...routes, 'dashboard/_layout': Layout }, { initialUrl: '/dashboard' });
      let node = screen.getByLabelText('Inicio').parent;
      while (node && StyleSheet.flatten(node.props.style)?.paddingBottom === undefined)
        node = node.parent;
      const bar = StyleSheet.flatten(node?.props.style);
      // El área de íconos y nombres conserva sus 72 de alto, sin importar el espacio del sistema.
      expect(bar.paddingBottom).toBe(bottom);
      expect(Number(bar.height) - bottom).toBe(72);
    },
  );

  it('moves to the information tab and shows the logout there', async () => {
    await renderRouter(routes, { initialUrl: '/dashboard' });
    await fireEvent.press(screen.getByLabelText('Información'));
    expect(screen.getByLabelText('Cerrar sesión')).toBeTruthy();
    expect(screen).toHavePathname('/dashboard/informacion');
  });
});
