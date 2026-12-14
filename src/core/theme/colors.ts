/**
 * Brand color palette and header gradient of the app.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { designTokens } from './design-tokens';

const { brand, semantic } = designTokens;

/** Compatibility aliases let existing screens adopt the v2 palette without changing behavior. */
export const colors = {
  primary: brand.primary,
  primaryDark: brand.primary,
  accent: brand.accent,
  background: brand.background,
  surface: brand.surface,
  text: brand.text,
  textSecondary: brand.muted,
  muted: brand.muted,
  border: brand.border,
  selectedSurface: brand.selectedSurface,
  onPrimary: brand.surface,
  shadow: brand.primary,
  critical: semantic.critical,
  criticalBackground: semantic.criticalBackground,
  warning: semantic.warning,
  warningBackground: semantic.warningBackground,
  success: semantic.success,
  successBackground: semantic.successBackground,
  info: semantic.info,
  infoBackground: semantic.infoBackground,
  authBackground: brand.background,
  authAction: brand.primary,
  authOnAction: brand.surface,
  authText: brand.text,
  authPlaceholder: brand.muted,
  authOutline: brand.border,
  authVersion: brand.primary,
  authError: semantic.critical,
  authPinError: semantic.critical,
  authPinPlaceholder: brand.border,
  emergency: semantic.critical,
  emergencyDark: semantic.critical,
  emergencyRing: semantic.criticalBackground,
  emergencyRingDark: brand.border,
} as const;

export const headerGradient = {
  colors: [colors.primary, colors.primary],
  locations: [0, 1],
} as const;
