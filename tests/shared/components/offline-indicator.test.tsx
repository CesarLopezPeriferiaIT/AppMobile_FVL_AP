/**
 * Tests for the offline badge: it appears without connection, disappears when
 * the connection comes back, is announced and never blocks touches.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { act, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { OFFLINE_LABEL, OfflineIndicator } from '../../../src/shared/components/offline-indicator';

const mockState: { offline: boolean } = { offline: false };

jest.mock('../../../src/shared/hooks/use-is-offline', () => ({
  useIsOffline: () => mockState.offline,
}));

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

const renderIndicator = () =>
  render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <OfflineIndicator />
    </SafeAreaProvider>,
  );

describe('OfflineIndicator', () => {
  it('renders nothing while online', async () => {
    mockState.offline = false;
    await renderIndicator();
    expect(screen.queryByLabelText(OFFLINE_LABEL)).toBeNull();
  });

  it('shows an announced badge at the top that does not capture touches', async () => {
    mockState.offline = true;
    await renderIndicator();
    const badge = screen.getByLabelText(OFFLINE_LABEL);
    expect(badge.props.accessibilityRole).toBe('alert');
    expect(badge.props.accessibilityLiveRegion).toBe('polite');
    expect(screen.getByText('Sin conexión')).toBeTruthy();
    const container = badge.parent;
    expect(StyleSheet.flatten(container?.props.style)).toMatchObject({
      position: 'absolute',
      pointerEvents: 'none',
      top: 51,
    });
    expect(StyleSheet.flatten(container?.props.style)).not.toHaveProperty('bottom');
  });

  it('disappears when the connection comes back', async () => {
    mockState.offline = true;
    const { rerender } = await renderIndicator();
    expect(screen.getByLabelText(OFFLINE_LABEL)).toBeTruthy();
    mockState.offline = false;
    await act(async () =>
      rerender(
        <SafeAreaProvider initialMetrics={METRICS}>
          <OfflineIndicator />
        </SafeAreaProvider>,
      ),
    );
    expect(screen.queryByLabelText(OFFLINE_LABEL)).toBeNull();
  });
});
