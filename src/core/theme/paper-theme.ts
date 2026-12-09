/**
 * React Native Paper theme built from the app palette.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { MD3LightTheme, type MD3Theme } from 'react-native-paper';

import { colors } from './colors';
import { designTokens } from './design-tokens';

const baseFonts = MD3LightTheme.fonts;
const bodyFont = designTokens.typography.body;
const boldFont = designTokens.typography.bodyBold;
const headingFont = designTokens.typography.heading;

export const paperTheme: MD3Theme = {
  ...MD3LightTheme,
  roundness: designTokens.radius.button,
  colors: {
    ...MD3LightTheme.colors,
    primary: colors.primary,
    onPrimary: colors.onPrimary,
    primaryContainer: colors.selectedSurface,
    onPrimaryContainer: colors.text,
    secondary: colors.accent,
    onSecondary: colors.primary,
    secondaryContainer: colors.selectedSurface,
    onSecondaryContainer: colors.text,
    error: colors.critical,
    errorContainer: colors.criticalBackground,
    onErrorContainer: colors.critical,
    background: colors.background,
    onBackground: colors.text,
    surface: colors.surface,
    onSurface: colors.text,
    surfaceVariant: colors.background,
    onSurfaceVariant: colors.textSecondary,
    outline: colors.border,
    outlineVariant: colors.border,
    tertiary: colors.info,
    tertiaryContainer: colors.infoBackground,
    onTertiary: colors.surface,
    onTertiaryContainer: colors.info,
    shadow: colors.shadow,
  },
  fonts: {
    ...baseFonts,
    default: { ...baseFonts.default, fontFamily: bodyFont, fontWeight: '400' },
    displayLarge: { ...baseFonts.displayLarge, fontFamily: headingFont, fontWeight: '600' },
    displayMedium: { ...baseFonts.displayMedium, fontFamily: headingFont, fontWeight: '600' },
    displaySmall: { ...baseFonts.displaySmall, fontFamily: headingFont, fontWeight: '600' },
    headlineLarge: { ...baseFonts.headlineLarge, fontFamily: headingFont, fontWeight: '600' },
    headlineMedium: { ...baseFonts.headlineMedium, fontFamily: headingFont, fontWeight: '600' },
    headlineSmall: { ...baseFonts.headlineSmall, fontFamily: headingFont, fontWeight: '600' },
    titleLarge: { ...baseFonts.titleLarge, fontFamily: headingFont, fontWeight: '600' },
    titleMedium: { ...baseFonts.titleMedium, fontFamily: boldFont, fontWeight: '700' },
    titleSmall: { ...baseFonts.titleSmall, fontFamily: boldFont, fontWeight: '700' },
    labelLarge: {
      ...baseFonts.labelLarge,
      fontFamily: boldFont,
      fontSize: designTokens.typography.labelSize,
      fontWeight: '700',
    },
    labelMedium: {
      ...baseFonts.labelMedium,
      fontFamily: boldFont,
      fontSize: designTokens.typography.labelSize,
      fontWeight: '700',
    },
    labelSmall: {
      ...baseFonts.labelSmall,
      fontFamily: bodyFont,
      fontSize: designTokens.typography.secondarySize,
      fontWeight: '400',
    },
    bodyLarge: {
      ...baseFonts.bodyLarge,
      fontFamily: bodyFont,
      fontSize: designTokens.typography.bodySize,
      fontWeight: '400',
    },
    bodyMedium: {
      ...baseFonts.bodyMedium,
      fontFamily: bodyFont,
      fontSize: designTokens.typography.bodySize,
      fontWeight: '400',
    },
    bodySmall: {
      ...baseFonts.bodySmall,
      fontFamily: bodyFont,
      fontSize: designTokens.typography.secondarySize,
      fontWeight: '400',
    },
  },
};
