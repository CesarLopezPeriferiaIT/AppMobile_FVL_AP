/**
 * PIN creation screen: the PIN is typed twice and saved only when both entries
 * match. There is no way to skip this step.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';

import { designTokens } from '../../../../core/theme';
import { PinBoxes, PinPad } from '../components/pin-pad';
import { PinMessage, PinScreenLayout } from '../components/pin-screen-layout';
import { usePinSetup } from '../hooks/use-pin-setup';
import { AUTH_TEXTS } from '../auth-texts';

export const PinSetupScreen = (): ReactElement => {
  const pin = usePinSetup();

  return (
    <PinScreenLayout
      title={pin.step === 'create' ? AUTH_TEXTS.createPin : AUTH_TEXTS.confirmPin}
      topSpacing={48}
      contentStyle={styles.setupContent}
    >
      <PinBoxes filled={pin.length} />
      {pin.message ? <PinMessage message={pin.message} /> : null}
      <PinPad onDigit={pin.pressDigit} onDelete={pin.deleteDigit} disabled={pin.isSaving} />
    </PinScreenLayout>
  );
};

const styles = StyleSheet.create({
  setupContent: {
    gap: designTokens.space.xxxl,
  },
});
