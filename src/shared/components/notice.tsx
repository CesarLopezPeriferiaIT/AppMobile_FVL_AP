/**
 * Error message for forms and fields: a pale pink box with an alert icon, or
 * plain centered red text for screens whose design shows errors inline.
 * Screen readers announce it as soon as it appears.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';

import { colors } from '../../core/theme';

export type NoticeProps = {
  readonly message: string;
  readonly compact?: boolean;
  readonly inline?: boolean;
};

export const Notice = ({ message, compact = false, inline = false }: NoticeProps): ReactElement =>
  inline ? (
    <Text
      variant={compact ? 'bodySmall' : 'bodyMedium'}
      style={styles.inlineText}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      {message}
    </Text>
  ) : (
    <View
      style={compact ? styles.compactNotice : styles.notice}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <MaterialCommunityIcons
        name="alert-circle-outline"
        size={compact ? 18 : 22}
        color={colors.critical}
        importantForAccessibility="no"
      />
      <Text variant={compact ? 'bodySmall' : 'bodyMedium'} style={styles.text}>
        {message}
      </Text>
    </View>
  );

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 16,
    borderRadius: 13,
    backgroundColor: colors.criticalBackground,
  },
  compactNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.criticalBackground,
  },
  text: {
    flex: 1,
    color: colors.critical,
  },
  inlineText: {
    color: colors.authError,
    textAlign: 'center',
  },
});
