/**
 * Labeled selector of the registration form, with its inline error; the options open in a
 * sheet.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useMemo, useState, type ReactElement } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';

import { colors, designTokens } from '../../../../core/theme';
import { Notice } from '../../../../shared/components/notice';
import { SelectOptionsSheet, type SelectOption } from './select-options-sheet';

export type SelectFieldProps<T extends string | number> = {
  readonly label: string;
  readonly value: T | null;
  readonly options: readonly SelectOption<T>[];
  readonly onSelect: (value: T) => void;
  readonly disabled?: boolean;
  readonly loading?: boolean;
  readonly error?: string | null;
  readonly searchable?: boolean;
  readonly testID?: string;
  /** Etiqueta pequeña, como la de los campos de los formularios clínicos. */
  readonly smallLabel?: boolean;
};

export const SelectField = <T extends string | number>({
  label,
  value,
  options,
  onSelect,
  disabled = false,
  loading = false,
  error = null,
  searchable = false,
  testID,
  smallLabel = false,
}: SelectFieldProps<T>): ReactElement => {
  const [isOpen, setOpen] = useState(false);
  const selected = useMemo(
    () => options.find((option) => option.value === value)?.label ?? null,
    [options, value],
  );
  const isDisabled = disabled || loading || options.length === 0;

  return (
    <View style={styles.field}>
      <Text variant="labelMedium" style={[styles.label, smallLabel && styles.smallLabel]}>
        {label}
      </Text>
      <Pressable
        testID={testID}
        onPress={() => setOpen(true)}
        disabled={isDisabled}
        style={[styles.input, error ? styles.inputError : null, isDisabled && styles.inputDisabled]}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={selected ? { text: selected } : undefined}
        accessibilityState={{ disabled: isDisabled, busy: loading }}
      >
        <Text
          variant="bodyMedium"
          style={selected ? styles.value : styles.placeholder}
          numberOfLines={1}
        >
          {selected ?? label}
        </Text>
        {loading ? (
          <ActivityIndicator size="small" color={colors.authAction} />
        ) : (
          <MaterialCommunityIcons
            name="chevron-down"
            size={22}
            color={colors.primary}
            importantForAccessibility="no"
          />
        )}
      </Pressable>
      {error ? <Notice message={error} compact inline /> : null}
      {isOpen ? (
        <SelectOptionsSheet
          visible={isOpen}
          title={label}
          value={value}
          options={options}
          searchable={searchable}
          onSelect={onSelect}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  field: {
    gap: designTokens.space.tight,
  },
  label: {
    color: colors.authText,
    fontSize: designTokens.typography.labelSize,
    fontFamily: designTokens.typography.bodyBold,
  },
  smallLabel: {
    color: colors.textSecondary,
    fontSize: designTokens.typography.secondarySize,
    lineHeight: designTokens.typography.secondaryLine,
  },
  input: {
    height: designTokens.control.input,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: designTokens.space.xs,
    paddingHorizontal: designTokens.space.sm,
    borderRadius: designTokens.radius.input,
    borderWidth: designTokens.border.thin,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  inputError: {
    borderColor: colors.errorBorder,
  },
  inputDisabled: {
    backgroundColor: colors.inputDisabled,
  },
  value: {
    flex: 1,
    fontSize: designTokens.typography.bodySize,
    color: colors.textSecondary,
  },
  placeholder: {
    flex: 1,
    fontSize: designTokens.typography.bodySize,
    color: colors.authPlaceholder,
  },
});
