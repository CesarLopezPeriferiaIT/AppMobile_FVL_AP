/**
 * Tests the ErrorBoundary exported by app/_layout.tsx: a screen that throws
 * while rendering shows the friendly error screen instead of a blank app.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { act } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';
import type { ReactElement } from 'react';

import RootLayout, { ErrorBoundary } from '../../app/_layout';
import type { AuthServices } from '../../src/features/authentication/infrastructure/auth-services';
import { useAuthStore } from '../../src/features/authentication/presentation/auth-store';
import { fakeServices } from '../support/fake-services';

const mockServices: { current: AuthServices } = { current: fakeServices() };

jest.mock('../../src/features/authentication/infrastructure/auth-services', () => ({
  getAuthServices: () => mockServices.current,
}));

// El indicador de red tiene sus propias pruebas; aquí el módulo nativo de jest-expo no emite eventos.
jest.mock('../../src/shared/hooks/use-is-offline', () => ({ useIsOffline: () => false }));

jest.setTimeout(20_000);

const Broken = (): ReactElement => {
  throw new Error('render failed: TypeError at line 42');
};

describe('root ErrorBoundary', () => {
  it('replaces a crashed screen with the friendly restart screen', async () => {
    // React registra el error capturado en consola; se silencia solo en esta prueba.
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    useAuthStore.setState({ status: 'unauthenticated' });
    await renderRouter(
      { _layout: { default: RootLayout, ErrorBoundary }, 'email-sign-in/index': Broken },
      { initialUrl: '/email-sign-in' },
    );
    await act(async () => undefined);
    expect(screen.getByText('Algo salió mal')).toBeTruthy();
    expect(screen.getByLabelText('Reiniciar la app')).toBeTruthy();
    expect(screen.queryByText(/TypeError|line 42/)).toBeNull();
    spy.mockRestore();
  });
});
