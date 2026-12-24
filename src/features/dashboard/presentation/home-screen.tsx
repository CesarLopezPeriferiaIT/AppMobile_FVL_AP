/**
 * Home tab of the main menu: app logo, session and outbox status, new patient and visits.
 * Emergencies are not an entry point: their protocols open inside an active visit.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ReactElement } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Button } from '../../../shared/components/app-button';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { brand, colors, designTokens } from '../../../core/theme';
import { AppIcon, ReauthBanner } from '../../authentication';
import { OutboxStatusPanel } from '../../offline';

export const UPCOMING_MESSAGE = 'Próximamente';

const MENU_BUTTON_HEIGHT = designTokens.control.button;
const MENU_ICON_SIZE = 24;

export const HomeScreen = (): ReactElement => {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: insets.top + designTokens.space.lg },
        ]}
        bounces={false}
      >
        <View style={styles.brandHeader}>
          <View style={styles.brandCopy}>
            <Text style={styles.eyebrow}>FUNDACIÓN VALLE DEL LILI</Text>
            <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">
              {brand.title}
            </Text>
          </View>
          <AppIcon size={64} />
        </View>

        <View style={styles.banners}>
          <ReauthBanner />
          <OutboxStatusPanel />
        </View>

        <Button
          mode="contained"
          onPress={() => router.push('/atencion-parto/new')}
          icon={({ color }) => (
            <MaterialCommunityIcons
              name="plus-circle-outline"
              size={MENU_ICON_SIZE}
              color={color}
            />
          )}
          contentStyle={styles.buttonContent}
          accessibilityRole="button"
          accessibilityLabel="Nuevo paciente"
        >
          Nuevo Paciente
        </Button>
        <Button
          variant="secondary"
          testID="ap-open-visits"
          onPress={() => router.push('/atencion-parto')}
        >
          Atención al parto · Visitas
        </Button>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: designTokens.space.screen,
    paddingBottom: designTokens.space.lg,
    gap: designTokens.space.md,
  },
  brandHeader: {
    minHeight: designTokens.control.brandHeader,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: designTokens.space.md,
  },
  brandCopy: { flex: 1, minWidth: 0, gap: designTokens.space.xxs },
  eyebrow: {
    color: colors.muted,
    fontSize: designTokens.typography.secondarySize,
  },
  title: {
    color: colors.primary,
    fontSize: designTokens.typography.headingMobile,
    lineHeight: designTokens.typography.headingLine,
    fontFamily: designTokens.typography.bodyBold,
  },
  banners: {
    gap: designTokens.space.sm,
  },
  buttonContent: {
    minHeight: MENU_BUTTON_HEIGHT,
    flexDirection: 'row-reverse',
  },
});
