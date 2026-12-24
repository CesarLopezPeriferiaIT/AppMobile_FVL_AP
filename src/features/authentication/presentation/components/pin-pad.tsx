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

import { colors, designTokens } from '../../../../core/theme';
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

// Medidas de las pantallas de PIN del diseño FVL (páginas 5 y 8 a 10).
const KEY_WIDTH = designTokens.control.pinKeyWidth;
const KEY_HEIGHT = designTokens.control.pinKeyHeight;
const KEY_GAP = designTokens.space.sm;
const KEYS_PER_ROW = 3;
const BOX_WIDTH = designTokens.control.pinWidth;
const BOX_HEIGHT = designTokens.control.pinHeight;

const styles = StyleSheet.create({
  boxes: {
    flexDirection: 'row',
    gap: designTokens.space.pinGap,
  },
  box: {
    width: BOX_WIDTH,
    height: BOX_HEIGHT,
    borderRadius: designTokens.radius.pin,
    borderWidth: designTokens.border.thin,
    borderColor: colors.authOutline,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: designTokens.space.pinBase,
  },
  boxError: {
    borderColor: colors.authPinError,
  },
  boxDash: {
    width: designTokens.control.pinDash,
    height: designTokens.border.thin,
    backgroundColor: colors.authPinPlaceholder,
  },
  boxDot: {
    width: designTokens.control.pinDot,
    height: designTokens.control.pinDot,
    borderRadius: designTokens.radius.pill,
    marginBottom: designTokens.space.sm,
    backgroundColor: colors.authText,
  },
  pad: {
    width: KEY_WIDTH * KEYS_PER_ROW + KEY_GAP * (KEYS_PER_ROW - 1),
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: designTokens.space.xs,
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
    opacity: designTokens.opacity.disabled,
  },
  keyLabel: {
    fontSize: designTokens.typography.pinKeySize,
    lineHeight: designTokens.typography.pinKeyLine,
    color: colors.authText,
  },
});
