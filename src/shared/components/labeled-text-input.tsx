/**
 * Text input of the FVL design system with its label above, for captures outside the step form.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */

import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';

import { colors, designTokens } from '../../core/theme';
import { AppTextInput, type AppTextInputProps } from './app-text-input';

export type LabeledTextInputProps = AppTextInputProps & { readonly label: string };

export const LabeledTextInput = ({ label, ...props }: LabeledTextInputProps): ReactElement => (
  <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <AppTextInput accessibilityLabel={label} {...props} />
  </View>
);

const styles = StyleSheet.create({
  field: { gap: designTokens.space.xs },
  label: {
    color: colors.textSecondary,
    fontFamily: designTokens.typography.bodyBold,
    fontSize: designTokens.typography.secondarySize,
    lineHeight: designTokens.typography.secondaryLine,
  },
});
