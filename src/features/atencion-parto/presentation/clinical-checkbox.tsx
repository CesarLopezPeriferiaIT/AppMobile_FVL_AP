/**
 * Accessible clinical checkbox and checkbox group.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { Children, createContext, useContext, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { ChoiceOption } from '../../../shared/components/choice-option';
import { colors, designTokens } from '../../../core/theme';

const INLINE_CHOICES = 2;
const InlineChoices = createContext(false);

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
  const inline = useContext(InlineChoices);
  return (
    <ChoiceOption
      label={label}
      selected={checked}
      disabled={disabled}
      testID={testID}
      inline={inline}
      onPress={onPress}
    />
  );
}

/** Opciones de una pregunta: hasta dos van en la misma fila; más de dos, una debajo de otra. */
export function ClinicalCheckboxGroup({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  const inline = Children.count(children) <= INLINE_CHOICES;
  return (
    <View style={styles.group}>
      <Text style={styles.groupLabel}>{label}</Text>
      <View style={[styles.choices, inline && styles.choicesInline]}>
        <InlineChoices.Provider value={inline}>{children}</InlineChoices.Provider>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: designTokens.space.xs },
  groupLabel: {
    color: colors.text,
    fontSize: designTokens.typography.labelSize,
    fontFamily: designTokens.typography.bodyBold,
  },
  choices: { gap: designTokens.space.xs },
  choicesInline: { flexDirection: 'row', gap: designTokens.space.sm },
});
