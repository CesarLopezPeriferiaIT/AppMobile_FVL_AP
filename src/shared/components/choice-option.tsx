/**
 * Selectable option of the FVL design system: bordered card with a round check mark.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */

import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactElement } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';

import { colors, designTokens } from '../../core/theme';

export type ChoiceOptionProps = {
  readonly label: string;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly testID?: string;
  readonly inline?: boolean;
  readonly onPress: () => void;
};

const CHECK_SIZE = 18;

export const ChoiceOption = ({
  label,
  selected,
  disabled,
  testID,
  inline = false,
  onPress,
}: ChoiceOptionProps): ReactElement => (
  <Pressable
    accessibilityRole="checkbox"
    accessibilityLabel={label}
    accessibilityState={{ checked: selected, disabled }}
    disabled={disabled}
    testID={testID}
    onPress={onPress}
    style={({ pressed }) => [
      styles.option,
      inline && styles.inline,
      selected && styles.selected,
      pressed && styles.pressed,
      disabled && styles.disabled,
    ]}
  >
    <View style={[styles.mark, selected && styles.markSelected]}>
      {selected ? (
        <MaterialCommunityIcons name="check" size={CHECK_SIZE} color={colors.onPrimary} />
      ) : null}
    </View>
    <Text style={[styles.label, selected && styles.labelSelected]}>{label}</Text>
  </Pressable>
);

const styles = StyleSheet.create({
  option: {
    minHeight: designTokens.control.choice,
    flexDirection: 'row',
    alignItems: 'center',
    gap: designTokens.space.sm,
    paddingHorizontal: designTokens.space.md,
    borderRadius: designTokens.radius.input,
    borderWidth: designTokens.border.thin,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  inline: { flex: 1 },
  selected: { borderWidth: designTokens.border.selected, borderColor: colors.primary },
  pressed: { backgroundColor: colors.selectedSurface },
  disabled: { backgroundColor: colors.inputDisabled },
  mark: {
    width: designTokens.control.choiceMark,
    height: designTokens.control.choiceMark,
    borderRadius: designTokens.radius.pill,
    borderWidth: designTokens.border.thin,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
  label: {
    flexShrink: 1,
    color: colors.text,
    fontSize: designTokens.typography.bodySize,
    lineHeight: designTokens.typography.bodyLine,
  },
  labelSelected: { fontFamily: designTokens.typography.bodyBold },
});
