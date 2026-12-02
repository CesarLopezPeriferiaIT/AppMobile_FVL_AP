/**
 * React Native Paper theme built from the app palette.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { MD3LightTheme, type MD3Theme } from 'react-native-paper';

import { colors } from './colors';

export const paperTheme: MD3Theme = {
  ...MD3LightTheme,
  roundness: 4,
  colors: {
    ...MD3LightTheme.colors,
    primary: colors.primaryDark,
    onPrimary: colors.onPrimary,
    primaryContainer: colors.accent,
    onPrimaryContainer: colors.text,
    secondary: colors.primary,
    onSecondary: colors.onPrimary,
    secondaryContainer: colors.accent,
    onSecondaryContainer: colors.text,
    error: colors.primaryDark,
    errorContainer: colors.accent,
    onErrorContainer: colors.text,
    background: colors.background,
    onBackground: colors.text,
    surface: colors.surface,
    onSurface: colors.text,
    surfaceVariant: colors.background,
    onSurfaceVariant: colors.textSecondary,
    shadow: colors.shadow,
  },
};
