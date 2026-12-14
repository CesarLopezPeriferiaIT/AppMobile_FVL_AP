/**
 * Accessible clinical checkbox and checkbox group.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Checkbox, Text } from 'react-native-paper';
import { colors, designTokens } from '../../../core/theme';

export function ClinicalCheckbox({
  label,
  checked,
  disabled,
  onPress,
  testID,
}: {
  readonly label: string;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly onPress: () => void;
  readonly testID?: string;
}) {
  return (
    <Checkbox.Item
      label={label}
      status={checked ? 'checked' : 'unchecked'}
      disabled={disabled}
      testID={testID}
      position="leading"
      color={colors.primary}
      uncheckedColor={colors.muted}
      labelStyle={styles.label}
      style={[styles.choice, checked && styles.selected]}
      onPress={onPress}
    />
  );
}

export function ClinicalCheckboxGroup({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupLabel}>{label}</Text>
      <View style={styles.choices}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: designTokens.space.xs },
  groupLabel: {
    color: colors.text,
    fontSize: designTokens.typography.labelSize,
    fontWeight: '700',
  },
  choices: { gap: designTokens.space.xs, flexDirection: 'row', flexWrap: 'wrap' },
  choice: {
    minHeight: designTokens.control.minHeight,
    minWidth: 100,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: designTokens.radius.input,
  },
  selected: { backgroundColor: colors.accent, borderColor: colors.primary },
  label: {
    color: colors.text,
    fontSize: designTokens.typography.bodySize,
    textAlign: 'left',
  },
});
