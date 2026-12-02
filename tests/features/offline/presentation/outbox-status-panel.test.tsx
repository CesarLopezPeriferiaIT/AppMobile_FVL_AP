/**
 * Render tests for the sync indicator and the outbox status hook.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { act, render, screen } from '@testing-library/react-native';

import { createOutboxStatusChannel } from '../../../../src/features/offline/application/outbox-status-channel';
import type { OutboxStatus } from '../../../../src/features/offline/domain/outbox-entry';
import {
  failedChangesMessage,
  pendingChangesMessage,
  syncingChangesMessage,
} from '../../../../src/features/offline/presentation/offline-messages';
import { OutboxStatusPanel } from '../../../../src/features/offline/presentation/outbox-status-panel';

const mockChannel = createOutboxStatusChannel();
const mockCounts: { current: OutboxStatus | Error } = {
  current: { pending: 0, sending: 0, failed: 0, isSyncing: false },
};

jest.mock('../../../../src/features/offline/infrastructure/offline-services', () => ({
  getOfflineServices: () => ({
    currentStatus: mockChannel.current,
    subscribeStatus: mockChannel.subscribe,
    refreshStatus: async () => {
      if (mockCounts.current instanceof Error) {
        throw mockCounts.current;
      }
      mockChannel.publish(mockCounts.current);
      return mockCounts.current;
    },
  }),
}));

jest.setTimeout(20_000);

beforeEach(() => {
  mockChannel.publish({ pending: 0, sending: 0, failed: 0, isSyncing: false });
});

describe('OutboxStatusPanel', () => {
  it('shows nothing when everything is synced', async () => {
    mockCounts.current = { pending: 0, sending: 0, failed: 0, isSyncing: false };
    await render(<OutboxStatusPanel />);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('counts on mount and shows pending and failed changes', async () => {
    mockCounts.current = { pending: 3, sending: 0, failed: 1, isSyncing: false };
    await render(<OutboxStatusPanel />);
    expect(await screen.findByText(pendingChangesMessage(3))).toBeTruthy();
    expect(screen.getByText(failedChangesMessage(1))).toBeTruthy();
  });

  it('follows the channel while a cycle is running', async () => {
    mockCounts.current = { pending: 2, sending: 0, failed: 0, isSyncing: false };
    await render(<OutboxStatusPanel />);
    await act(async () => {
      mockChannel.publish({ pending: 1, sending: 1, failed: 0, isSyncing: true });
    });
    expect(screen.getByText(syncingChangesMessage(2))).toBeTruthy();
    await act(async () => {
      mockChannel.publish({ pending: 0, sending: 0, failed: 2, isSyncing: false });
    });
    expect(screen.queryByText(syncingChangesMessage(2))).toBeNull();
    expect(screen.getByText(failedChangesMessage(2))).toBeTruthy();
  });

  it('stays hidden when the local database cannot be read', async () => {
    mockCounts.current = new Error('database unavailable');
    await render(<OutboxStatusPanel />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('offline messages', () => {
  it('uses singular and plural', () => {
    expect(pendingChangesMessage(1)).toBe('Tienes 1 cambio pendiente por sincronizar.');
    expect(pendingChangesMessage(4)).toBe('Tienes 4 cambios pendientes por sincronizar.');
    expect(syncingChangesMessage(1)).toBe('Sincronizando 1 cambio…');
    expect(failedChangesMessage(1)).toBe('1 cambio no se pudo enviar.');
    expect(failedChangesMessage(3)).toBe('3 cambios no se pudieron enviar.');
  });
});
