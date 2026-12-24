/**
 * Branded launch screen shown once, on a cold start, while the session status
 * is resolved. It stays at least brand.splashMinDurationMs and then hands over
 * to the single route of the resolved status, with the existing routing rules.
 * Later visits to the entry route redirect right away, as before the launch
 * screen existed.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { Redirect } from 'expo-router';
import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { brand, colors, designTokens } from '../../../../core/theme';
import { useAuthStore } from '../auth-store';
import {
  AppIcon,
  PartnerLogos,
  PIN_ICON_SIZE,
  ProgramLogo,
  VersionLabel,
} from '../components/auth-branding';
import { hideNativeSplash } from '../native-splash';
import { ROUTE_BY_STATUS } from '../routes';
import { useLaunchScreen } from '../hooks/use-minimum-delay';

const loadingStyles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});

export const LaunchScreen = (): ReactElement => {
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom + 24 }]}
      onLayout={hideNativeSplash}
      accessibilityLabel={`${brand.title}, cargando`}
    >
      <PartnerLogos />
      <ProgramLogo />
      <VersionLabel />
      <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">
        {brand.title}
      </Text>
      <AppIcon size={PIN_ICON_SIZE} />
    </View>
  );
};

export const LaunchGate = (): ReactElement => {
  const status = useAuthStore((state) => state.status);
  const route = ROUTE_BY_STATUS[status];
  const isLaunching = useLaunchScreen(route !== null, brand.splashMinDurationMs);

  if (isLaunching) {
    return <LaunchScreen />;
  }
  // Después del arranque, un estado sin ruta vuelve a la espera que había antes de la pantalla inicial.
  return route ? (
    <Redirect href={route} />
  ) : (
    <View style={loadingStyles.container}>
      <ActivityIndicator accessibilityLabel="Cargando sesión" />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingHorizontal: designTokens.space.screen,
    backgroundColor: colors.authBackground,
  },
  title: {
    color: colors.authAction,
    fontSize: designTokens.typography.brandSize,
    lineHeight: designTokens.typography.brandLine,
    fontFamily: designTokens.typography.bodyBold,
    textAlign: 'center',
  },
});
