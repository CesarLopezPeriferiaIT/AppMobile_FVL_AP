/**
 * Tests for the unexpected error screen: friendly text without technical
 * details, restart through reloadAppAsync and a fallback when it fails.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppErrorScreen } from '../../../src/shared/components/app-error-screen';

const mockReload = jest.fn(async () => undefined);

jest.mock('expo', () => ({
  ...jest.requireActual<object>('expo'),
  reloadAppAsync: () => mockReload(),
}));

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

const renderScreen = (props: Parameters<typeof AppErrorScreen>[0]) =>
  render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <PaperProvider>
        <AppErrorScreen {...props} />
      </PaperProvider>
    </SafeAreaProvider>,
  );

beforeEach(() => mockReload.mockClear());

describe('AppErrorScreen', () => {
  it('explains the problem in Spanish without technical details', async () => {
    await renderScreen({ onRetry: jest.fn() });
    expect(screen.getByText('Algo salió mal')).toBeTruthy();
    expect(
      screen.getByText('La app tuvo un problema inesperado. Reiníciala para seguir usándola.'),
    ).toBeTruthy();
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/Error|code|stack|undefined/);
  });

  it('restarts the app with reloadAppAsync from expo', async () => {
    const onRetry = jest.fn();
    await renderScreen({ onRetry });
    await fireEvent.press(screen.getByLabelText('Reiniciar la app'));
    expect(mockReload).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('falls back to remounting when the app cannot be reloaded', async () => {
    const onRetry = jest.fn();
    await renderScreen({
      onRetry,
      reload: async () => {
        throw new Error('reload unavailable');
      },
    });
    await fireEvent.press(screen.getByLabelText('Reiniciar la app'));
    await waitFor(() => expect(onRetry).toHaveBeenCalledTimes(1));
  });
});
