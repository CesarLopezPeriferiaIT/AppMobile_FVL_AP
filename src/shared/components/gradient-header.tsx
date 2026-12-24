/**
 * Coral gradient header with rounded bottom corners that starts below the
 * status bar. Each screen adds its own spacing and content.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { LinearGradient } from 'expo-linear-gradient';
import type { ReactElement, ReactNode } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { designTokens, headerGradient } from '../../core/theme';

export type GradientHeaderProps = {
  readonly children: ReactNode;
  readonly topSpacing: number;
  readonly style?: StyleProp<ViewStyle>;
};

export const GradientHeader = ({
  children,
  topSpacing,
  style,
}: GradientHeaderProps): ReactElement => {
  const insets = useSafeAreaInsets();

  return (
    <LinearGradient
      colors={headerGradient.colors}
      locations={headerGradient.locations}
      style={[styles.header, { paddingTop: insets.top + topSpacing }, style]}
    >
      {children}
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: designTokens.space.screen,
    borderBottomLeftRadius: designTokens.radius.sheet,
    borderBottomRightRadius: designTokens.radius.sheet,
  },
});
