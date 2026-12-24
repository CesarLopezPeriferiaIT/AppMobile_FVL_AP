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

import { colors, designTokens } from '../../core/theme';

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
    gap: designTokens.space.sm,
    padding: designTokens.space.md,
    borderRadius: designTokens.radius.card,
    borderWidth: designTokens.border.thin,
    borderColor: colors.criticalBorder,
    backgroundColor: colors.criticalBackground,
  },
  compactNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: designTokens.space.xs,
    paddingHorizontal: designTokens.space.sm,
    paddingVertical: designTokens.space.xs,
    borderRadius: designTokens.radius.inner,
    borderWidth: designTokens.border.thin,
    borderColor: colors.criticalBorder,
    backgroundColor: colors.criticalBackground,
  },
  text: {
    flex: 1,
    color: colors.criticalTitle,
  },
  inlineText: {
    color: colors.authError,
    textAlign: 'center',
  },
});
