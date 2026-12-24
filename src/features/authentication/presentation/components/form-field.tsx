/**
 * Labeled text field of the authentication forms, with its inline error.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';

import { colors, designTokens } from '../../../../core/theme';
import { AppTextInput, type AppTextInputProps } from '../../../../shared/components/app-text-input';
import { Notice } from '../../../../shared/components/notice';

export type FormFieldProps = Omit<AppTextInputProps, 'error'> & {
  readonly label: string;
  readonly error: string | null;
};

export const FormField = ({ label, error, ...input }: FormFieldProps): ReactElement => (
  <View style={styles.field}>
    <Text variant="labelMedium" style={styles.label}>
      {label}
    </Text>
    <AppTextInput
      placeholder={label}
      autoCapitalize="none"
      autoCorrect={false}
      error={Boolean(error)}
      accessibilityLabel={label}
      {...input}
    />
    {error ? <Notice message={error} compact inline /> : null}
  </View>
);

const styles = StyleSheet.create({
  field: {
    gap: designTokens.space.tight,
  },
  label: {
    color: colors.authText,
    fontSize: designTokens.typography.labelSize,
    fontFamily: designTokens.typography.bodyBold,
  },
});
