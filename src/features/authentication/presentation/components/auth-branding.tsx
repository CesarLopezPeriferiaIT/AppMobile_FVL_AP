/**
 * Brand pieces of the authentication screens: the app icon (PIN, login and
 * launch screen) and the partner logos, program logo and version label shared
 * by the login and the launch screen.
 * The images come from core/theme/brand-assets.ts; a missing one is hidden.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactElement } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';

import { brand, brandAssets, colors, designTokens, type BrandLogo } from '../../../../core/theme';
import { appVersionLabel } from '../app-version';

const APP_ICON_SIZE = 120;
export const PIN_ICON_SIZE = 140;

const Logo = ({ logo }: { readonly logo: BrandLogo }): ReactElement => (
  <Image
    source={logo.source}
    style={[styles.logo, { width: logo.width, height: logo.height }]}
    resizeMode="contain"
    accessible
    accessibilityRole="image"
    accessibilityLabel={logo.label}
  />
);

export const AppIcon = ({ size }: { readonly size?: number }): ReactElement =>
  brandAssets.appIcon ? (
    <Logo
      logo={size ? { ...brandAssets.appIcon, width: size, height: size } : brandAssets.appIcon}
    />
  ) : (
    // Mientras llega el ícono de la app se muestra el ícono genérico de brand.ts.
    <View style={styles.iconFallback} importantForAccessibility="no-hide-descendants">
      <MaterialCommunityIcons
        name={brand.headerIcon}
        size={APP_ICON_SIZE / 2}
        color={colors.authOnAction}
      />
    </View>
  );

// Logos aliados, logo del programa y versión: los comparten el login y la pantalla inicial.
export const PartnerLogos = (): ReactElement | null =>
  brandAssets.partnerLogos.length > 0 ? (
    <View style={styles.partnerLogos}>
      {brandAssets.partnerLogos.map((logo) => (
        <Logo key={logo.label} logo={logo} />
      ))}
    </View>
  ) : null;

export const ProgramLogo = (): ReactElement | null =>
  brandAssets.programLogo ? <Logo logo={brandAssets.programLogo} /> : null;

export const VersionLabel = (): ReactElement | null => {
  const versionLabel = appVersionLabel();
  return versionLabel ? (
    <Text variant="bodyMedium" style={styles.version}>
      {versionLabel}
    </Text>
  ) : null;
};

export const LoginBranding = (): ReactElement => (
  <View style={styles.branding}>
    <PartnerLogos />
    <ProgramLogo />
    <VersionLabel />
    <AppIcon />
  </View>
);

const styles = StyleSheet.create({
  logo: { flexShrink: 1 },
  branding: {
    alignItems: 'center',
    gap: designTokens.space.sm,
    marginTop: designTokens.space.sm,
  },
  partnerLogos: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: designTokens.space.xl,
  },
  version: {
    color: colors.authVersion,
    fontFamily: designTokens.typography.bodyMedium,
  },
  iconFallback: {
    width: APP_ICON_SIZE,
    height: APP_ICON_SIZE,
    borderRadius: APP_ICON_SIZE / 2,
    backgroundColor: colors.authAction,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
