/**
 * Brand color palette and header gradient of the app.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { designTokens } from './design-tokens';

const { brand, semantic } = designTokens;

/** Compatibility aliases let existing screens adopt the FVL palette without changing behavior. */
export const colors = {
  primary: brand.primary,
  primaryDark: brand.primary,
  accent: brand.secondary,
  secondary: brand.secondary,
  onSecondary: brand.primary,
  background: brand.background,
  surface: brand.surface,
  text: brand.text,
  textSecondary: brand.muted,
  muted: brand.muted,
  border: brand.border,
  placeholder: brand.placeholder,
  selectedBorder: brand.selectedBorder,
  disabledBackground: brand.disabledBackground,
  disabledText: brand.disabledText,
  inputDisabled: brand.inputDisabled,
  focusRing: brand.focusRing,
  errorBorder: brand.errorBorder,
  errorRing: brand.errorRing,
  scrim: brand.scrim,
  transparent: brand.transparent,
  selectedSurface: brand.selectedSurface,
  onPrimary: brand.surface,
  shadow: brand.primary,
  critical: semantic.critical,
  criticalBackground: semantic.criticalBackground,
  criticalTitle: semantic.criticalTitle,
  criticalBorder: semantic.criticalBorder,
  warning: semantic.warning,
  warningBorder: semantic.warningBorder,
  successBorder: semantic.successBorder,
  infoBorder: semantic.infoBorder,
  warningBackground: semantic.warningBackground,
  success: semantic.success,
  successBackground: semantic.successBackground,
  info: semantic.info,
  infoBackground: semantic.infoBackground,
  authBackground: brand.background,
  authAction: brand.primary,
  authOnAction: brand.surface,
  authText: brand.text,
  authPlaceholder: brand.placeholder,
  authOutline: brand.border,
  authVersion: brand.teal,
  authError: semantic.critical,
  authPinError: brand.pinError,
  authPinPlaceholder: brand.placeholder,
  emergency: semantic.critical,
  emergencyDark: semantic.critical,
  emergencyRing: semantic.criticalBackground,
  emergencyRingDark: semantic.criticalBorder,
} as const;

export const headerGradient = {
  colors: [colors.primary, colors.primary],
  locations: [0, 1],
} as const;
