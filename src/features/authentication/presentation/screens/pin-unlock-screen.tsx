/**
 * PIN screen shown while the app is locked; the PIN is checked on the fourth digit and the
 * link below the pad leads to the email sign in.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { ReactElement } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';

import { colors, designTokens } from '../../../../core/theme';
import { remainingAttemptsMessage, WRONG_PIN_TITLE } from '../auth-messages';
import { PinBoxes, PinPad } from '../components/pin-pad';
import { PinMessage, PinScreenLayout } from '../components/pin-screen-layout';
import { usePinUnlock } from '../hooks/use-pin-unlock';
import { AUTH_TEXTS } from '../auth-texts';

export const PinUnlockScreen = (): ReactElement => {
  const pin = usePinUnlock();

  return (
    <PinScreenLayout title={AUTH_TEXTS.enterPin} topSpacing={56}>
      {/* El rojo se quita en cuanto se teclea el siguiente intento. */}
      <PinBoxes filled={pin.length} error={pin.isWrongPin && pin.length === 0} />
      {pin.isWrongPin && pin.remainingAttempts !== null ? (
        <View
          style={styles.wrongPin}
          accessible
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.wrongPinTitle}>{WRONG_PIN_TITLE}</Text>
          <Text style={styles.wrongPinDetail}>
            {remainingAttemptsMessage(pin.remainingAttempts)}
          </Text>
        </View>
      ) : pin.message ? (
        <PinMessage message={pin.message} />
      ) : null}
      <PinPad onDigit={pin.pressDigit} onDelete={pin.deleteDigit} disabled={pin.isVerifying} />
      <Pressable
        onPress={pin.useEmail}
        disabled={pin.isVerifying}
        style={styles.linkButton}
        accessibilityRole="button"
        accessibilityLabel={AUTH_TEXTS.useEmail}
      >
        <Text style={styles.link}>{AUTH_TEXTS.useEmail}</Text>
      </Pressable>
    </PinScreenLayout>
  );
};

const styles = StyleSheet.create({
  wrongPin: {
    alignItems: 'center',
    gap: 2,
  },
  wrongPinTitle: {
    color: colors.authPinError,
    fontSize: designTokens.typography.bodySize,
    textAlign: 'center',
  },
  wrongPinDetail: {
    color: colors.authPinError,
    fontSize: designTokens.typography.secondarySize,
    textAlign: 'center',
  },
  link: {
    color: colors.authAction,
    fontSize: designTokens.typography.labelSize,
    textDecorationLine: 'underline',
  },
  linkButton: {
    minHeight: 44,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
});
