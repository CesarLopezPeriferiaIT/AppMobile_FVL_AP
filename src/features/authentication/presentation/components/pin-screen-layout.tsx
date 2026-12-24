/**
 * Common layout of the PIN screens (creation and unlock): background, scroll,
 * app icon and title, with the screen content below. Also the inline message
 * both screens show under the boxes.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { Stack } from 'expo-router';
import type { ReactElement, ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, designTokens } from '../../../../core/theme';
import { Notice } from '../../../../shared/components/notice';
import { AppIcon, PIN_ICON_SIZE } from './auth-branding';

type PinScreenLayoutProps = {
  readonly title: string;
  readonly topSpacing: number;
  readonly contentStyle?: StyleProp<ViewStyle>;
  readonly children: ReactNode;
};

export const PinScreenLayout = ({
  title,
  topSpacing,
  contentStyle,
  children,
}: PinScreenLayoutProps): ReactElement => {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ statusBarStyle: 'dark' }} />
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          contentStyle,
          { paddingTop: insets.top + topSpacing, paddingBottom: insets.bottom + 24 },
        ]}
        bounces={false}
      >
        <AppIcon size={PIN_ICON_SIZE} />
        <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        {children}
      </ScrollView>
    </View>
  );
};

export const PinMessage = ({ message }: { readonly message: string }): ReactElement => (
  <View style={styles.message}>
    <Notice message={message} inline />
  </View>
);

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.authBackground,
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: designTokens.space.screen,
    gap: designTokens.space.lg,
  },
  title: {
    color: colors.authText,
    fontSize: designTokens.typography.headingMobile,
    lineHeight: designTokens.typography.headingLine,
    fontFamily: designTokens.typography.body,
    textAlign: 'center',
  },
  message: {
    alignSelf: 'stretch',
  },
});
