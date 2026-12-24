/**
 * Small sync indicator: how many changes are waiting to reach the server and
 * how many could not be sent. Shows nothing when everything is synced.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';

import { designTokens } from '../../../core/theme';
import { Notice } from '../../../shared/components/notice';
import {
  failedChangesMessage,
  pendingChangesMessage,
  syncingChangesMessage,
} from './offline-messages';
import { useOutboxStatus } from './use-outbox-status';

export const OutboxStatusPanel = (): ReactElement | null => {
  const { pending, sending, failed, isSyncing } = useOutboxStatus();
  const waiting = pending + sending;
  if (waiting === 0 && failed === 0) {
    return null;
  }
  return (
    <View style={styles.panel}>
      {waiting > 0 ? (
        <Notice
          compact
          message={isSyncing ? syncingChangesMessage(waiting) : pendingChangesMessage(waiting)}
        />
      ) : null}
      {failed > 0 ? <Notice compact message={failedChangesMessage(failed)} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  panel: {
    gap: designTokens.space.xs,
  },
});
