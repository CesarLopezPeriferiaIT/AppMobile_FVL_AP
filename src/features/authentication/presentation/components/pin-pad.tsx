/**
 * Numeric keypad and digit boxes of the PIN screens; the PIN is checked on the fourth
 * digit, with no confirm key.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactElement } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';

import { colors } from '../../../../core/theme';
import { PIN_LENGTH } from '../../domain/pin-rules';
import { AUTH_TEXTS } from '../auth-texts';

const DIGIT_ROWS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

type PinPadProps = {
  readonly onDigit: (digit: string) => void;
  readonly onDelete: () => void;
  readonly disabled: boolean;
};

type KeyProps = {
  readonly label: string;
  readonly onPress: () => void;
  readonly disabled: boolean;
  readonly children: ReactElement;
};

const Key = ({ label, onPress, disabled, children }: KeyProps): ReactElement => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled }}
    style={({ pressed }) => [
      styles.key,
      pressed && styles.keyPressed,
      disabled && styles.keyDisabled,
    ]}
  >
    {children}
  </Pressable>
);

const DigitKey = ({
  digit,
  onDigit,
  disabled,
}: {
  readonly digit: string;
  readonly onDigit: (digit: string) => void;
  readonly disabled: boolean;
}): ReactElement => (
  <Key label={AUTH_TEXTS.digitKey(digit)} onPress={() => onDigit(digit)} disabled={disabled}>
    <Text style={styles.keyLabel}>{digit}</Text>
  </Key>
);

type PinBoxesProps = {
  readonly filled: number;
  readonly error?: boolean;
};

export const PinBoxes = ({ filled, error = false }: PinBoxesProps): ReactElement => (
  <View
    style={styles.boxes}
    accessible
    accessibilityLabel={`${filled} de ${PIN_LENGTH} dígitos ingresados`}
  >
    {Array.from({ length: PIN_LENGTH }, (_, index) => (
      <View key={index} style={[styles.box, error && styles.boxError]}>
        <View style={index < filled ? styles.boxDot : styles.boxDash} />
      </View>
    ))}
  </View>
);

export const PinPad = ({ onDigit, onDelete, disabled }: PinPadProps): ReactElement => (
  <View style={styles.pad}>
    {DIGIT_ROWS.map((digit) => (
      <DigitKey key={digit} digit={digit} onDigit={onDigit} disabled={disabled} />
    ))}
    <Key label={AUTH_TEXTS.deleteDigit} onPress={onDelete} disabled={disabled}>
      <MaterialCommunityIcons name="backspace-outline" size={34} color={colors.authText} />
    </Key>
    <DigitKey digit="0" onDigit={onDigit} disabled={disabled} />
    <View style={styles.key} accessibilityElementsHidden importantForAccessibility="no" />
  </View>
);

// PENDIENTE: medidas estimadas de las pantallas de PIN del Figma (1 px del marco ≈ 1 pt); confirmar con el Figma.
const KEY_WIDTH = 104;
const KEY_HEIGHT = 68;
const KEY_GAP = 12;
const KEYS_PER_ROW = 3;
const BOX_WIDTH = 52;
const BOX_HEIGHT = 56;

const styles = StyleSheet.create({
  boxes: {
    flexDirection: 'row',
    gap: 16,
  },
  box: {
    width: BOX_WIDTH,
    height: BOX_HEIGHT,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.authOutline,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 10,
  },
  boxError: {
    borderColor: colors.authPinError,
  },
  boxDash: {
    width: 16,
    height: 1,
    backgroundColor: colors.authPinPlaceholder,
  },
  boxDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginBottom: 12,
    backgroundColor: colors.authText,
  },
  pad: {
    width: KEY_WIDTH * KEYS_PER_ROW + KEY_GAP * (KEYS_PER_ROW - 1),
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 8,
  },
  key: {
    width: KEY_WIDTH,
    height: KEY_HEIGHT,
    borderRadius: KEY_HEIGHT / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyPressed: {
    backgroundColor: colors.authOutline,
  },
  keyDisabled: {
    opacity: 0.35,
  },
  keyLabel: {
    fontSize: 40,
    lineHeight: 48,
    color: colors.authText,
  },
});
