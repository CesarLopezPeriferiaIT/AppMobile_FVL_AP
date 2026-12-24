/**
 * Text input of the FVL design system: label above, 16 radius and a soft ring on focus and error.
 * Value, validation and events stay in the caller.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */

import { useState, type ComponentProps, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { TextInput } from 'react-native-paper';

import { colors, designTokens } from '../../core/theme';

export type AppTextInputProps = Omit<
  ComponentProps<typeof TextInput>,
  'mode' | 'label' | 'outlineColor' | 'activeOutlineColor' | 'outlineStyle'
>;

export const AppTextInput = ({
  error = false,
  disabled = false,
  style,
  onFocus,
  onBlur,
  ...props
}: AppTextInputProps): ReactElement => {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.ring, focused && styles.ringFocused, error && styles.ringError]}>
      <TextInput
        {...props}
        mode="outlined"
        error={error}
        disabled={disabled}
        outlineColor={error ? colors.errorBorder : colors.border}
        activeOutlineColor={error ? colors.errorBorder : colors.primary}
        outlineStyle={[styles.outline, error && styles.outlineError]}
        textColor={colors.textSecondary}
        placeholderTextColor={colors.placeholder}
        contentStyle={styles.content}
        style={[styles.input, disabled && styles.inputDisabled, style]}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  ring: {
    margin: -designTokens.border.ring,
    borderWidth: designTokens.border.ring,
    borderColor: colors.transparent,
    borderRadius: designTokens.radius.inputRing,
  },
  ringFocused: { borderColor: colors.focusRing },
  ringError: { borderColor: colors.errorRing },
  outline: { borderRadius: designTokens.radius.input, borderWidth: designTokens.border.thin },
  outlineError: { borderColor: colors.errorBorder },
  content: {
    paddingHorizontal: designTokens.space.sm,
    fontFamily: designTokens.typography.body,
  },
  input: {
    height: designTokens.control.input,
    fontSize: designTokens.typography.bodySize,
    backgroundColor: colors.surface,
  },
  inputDisabled: { backgroundColor: colors.inputDisabled },
});
