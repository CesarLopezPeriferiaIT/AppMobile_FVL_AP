/**
 * Discreet notice shown while the server session must be renewed. Local use
 * goes on; the action opens the login in reauthentication mode.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../../../../shared/components/app-button';

import { designTokens } from '../../../../core/theme';
import { Notice } from '../../../../shared/components/notice';
import { REAUTH_BANNER_MESSAGE } from '../auth-messages';
import { useAuthStore } from '../auth-store';
import { AUTH_TEXTS } from '../auth-texts';

export const ReauthBanner = (): ReactElement | null => {
  const syncStatus = useAuthStore((state) => state.syncStatus);
  const openLogin = useAuthStore((state) => state.openLogin);

  if (syncStatus !== 'reauth-required') {
    return null;
  }
  return (
    <View style={styles.banner}>
      <Notice message={REAUTH_BANNER_MESSAGE} compact />
      <Button
        mode="text"
        compact
        style={styles.action}
        onPress={() => openLogin()}
        accessibilityRole="button"
        accessibilityLabel={AUTH_TEXTS.signInToSync}
      >
        {AUTH_TEXTS.signInShort}
      </Button>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    gap: designTokens.space.xxs,
  },
  action: {
    alignSelf: 'flex-end',
    minHeight: designTokens.control.minHeight,
    justifyContent: 'center',
  },
});
