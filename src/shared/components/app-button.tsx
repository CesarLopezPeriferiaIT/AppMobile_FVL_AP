/**
 * Button of the FVL design system. It only sets the look; behavior, texts and accessibility
 * come from the caller through the same props of the Paper button.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */

import type { ComponentProps, ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import { Button as PaperButton } from 'react-native-paper';

import { colors, designTokens } from '../../core/theme';

type PaperButtonProps = ComponentProps<typeof PaperButton>;
export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'emergency' | 'text';
export type AppButtonProps = PaperButtonProps & { readonly variant?: ButtonVariant };

const VARIANT_BY_MODE: Readonly<Record<string, ButtonVariant>> = {
  contained: 'primary',
  outlined: 'outline',
};

const LOOK = {
  primary: { mode: 'contained', buttonColor: colors.primary, textColor: colors.onPrimary },
  secondary: { mode: 'contained', buttonColor: colors.secondary, textColor: colors.onSecondary },
  emergency: { mode: 'contained', buttonColor: colors.emergency, textColor: colors.onPrimary },
  outline: { mode: 'outlined', buttonColor: colors.surface, textColor: colors.primary },
  text: { mode: 'text', buttonColor: undefined, textColor: colors.text },
} as const;

export const Button = ({
  variant,
  mode,
  style,
  contentStyle,
  labelStyle,
  ...props
}: AppButtonProps): ReactElement => {
  const kind = variant ?? VARIANT_BY_MODE[mode ?? ''] ?? 'text';
  return (
    <PaperButton
      {...LOOK[kind]}
      {...props}
      style={[styles.button, kind === 'outline' && styles.outline, style]}
      contentStyle={[kind === 'text' ? styles.textContent : styles.content, contentStyle]}
      labelStyle={[styles.label, kind === 'text' && styles.textLabel, labelStyle]}
    />
  );
};

const styles = StyleSheet.create({
  button: { borderRadius: designTokens.radius.button, margin: designTokens.space.none },
  outline: { borderColor: colors.primary },
  content: { minHeight: designTokens.control.button },
  textContent: { minHeight: designTokens.control.minHeight },
  label: {
    fontFamily: designTokens.typography.body,
    fontSize: designTokens.typography.bodySize,
    lineHeight: designTokens.typography.bodyLine,
  },
  textLabel: { fontFamily: designTokens.typography.bodyBold },
});
