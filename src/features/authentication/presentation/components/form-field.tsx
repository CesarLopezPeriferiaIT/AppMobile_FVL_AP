/**
 * Labeled text field of the authentication forms, with its inline error.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { ComponentProps, ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, TextInput } from 'react-native-paper';

import { colors, designTokens } from '../../../../core/theme';
import { Notice } from '../../../../shared/components/notice';

export type FormFieldProps = Omit<ComponentProps<typeof TextInput>, 'mode' | 'error'> & {
  readonly label: string;
  readonly error: string | null;
};

export const FormField = ({ label, error, ...input }: FormFieldProps): ReactElement => (
  <View style={styles.field}>
    <Text variant="labelMedium" style={styles.label}>
      {label}
    </Text>
    <TextInput
      mode="outlined"
      placeholder={label}
      autoCapitalize="none"
      autoCorrect={false}
      outlineColor={error ? colors.authError : colors.surface}
      activeOutlineColor={error ? colors.authError : colors.authAction}
      outlineStyle={styles.inputOutline}
      textColor={colors.authText}
      placeholderTextColor={colors.authPlaceholder}
      style={styles.input}
      accessibilityLabel={label}
      {...input}
    />
    {error ? <Notice message={error} compact inline /> : null}
  </View>
);

const styles = StyleSheet.create({
  field: {
    gap: 6,
  },
  label: {
    color: colors.authText,
    fontSize: designTokens.typography.labelSize,
    fontWeight: '600',
    letterSpacing: 0,
  },
  input: {
    height: designTokens.control.minHeight,
    fontSize: designTokens.typography.bodySize,
    backgroundColor: colors.surface,
  },
  inputOutline: {
    borderRadius: designTokens.radius.input,
  },
});
