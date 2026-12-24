/**
 * Small badge at the top of the screen shown while the device has no
 * connection; it disappears as soon as the connection comes back.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, designTokens } from '../../core/theme';
import { useIsOffline } from '../hooks/use-is-offline';

export const OFFLINE_LABEL = 'Sin conexión a internet';

export const OfflineIndicator = (): ReactElement | null => {
  const isOffline = useIsOffline();
  const insets = useSafeAreaInsets();
  if (!isOffline) {
    return null;
  }
  // Arriba y sin capturar toques: nunca tapa ni bloquea los botones de la parte inferior.
  return (
    <View style={[styles.container, { top: insets.top + 4 }]}>
      <View
        style={styles.badge}
        accessible
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        accessibilityLabel={OFFLINE_LABEL}
      >
        <MaterialCommunityIcons
          name="wifi-off"
          size={16}
          color={colors.onPrimary}
          importantForAccessibility="no"
        />
        <Text variant="labelMedium" style={styles.text}>
          Sin conexión
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    pointerEvents: 'none',
    zIndex: 10,
    elevation: designTokens.elevation.overlay,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: designTokens.space.tight,
    paddingHorizontal: designTokens.space.sm,
    paddingVertical: designTokens.space.tight,
    borderRadius: designTokens.radius.pill,
    backgroundColor: colors.text,
  },
  text: {
    color: colors.onPrimary,
  },
});
