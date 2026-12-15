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
import { Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { brand, colors, designTokens } from '../../../core/theme';
import { AppIcon, ReauthBanner } from '../../authentication';
import { OutboxStatusPanel } from '../../offline';

export const UPCOMING_MESSAGE = 'Próximamente';

const MENU_BUTTON_HEIGHT = designTokens.control.minHeight;
const MENU_ICON_SIZE = 20;
const MENU_LABEL_SIZE = designTokens.typography.bodySize;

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
          buttonColor={colors.primary}
          textColor={colors.authOnAction}
          style={styles.button}
          contentStyle={styles.buttonContent}
          labelStyle={styles.buttonLabel}
          accessibilityRole="button"
          accessibilityLabel="Nuevo paciente"
        >
          Nuevo Paciente
        </Button>
        <Button
          mode="outlined"
          testID="ap-open-visits"
          onPress={() => router.push('/atencion-parto')}
          textColor={colors.primary}
          style={styles.visitsButton}
          contentStyle={styles.buttonContent}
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
    paddingHorizontal: designTokens.space.lg,
    paddingBottom: designTokens.space.lg,
    gap: designTokens.space.md,
  },
  brandHeader: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: designTokens.space.md,
  },
  brandCopy: { flex: 1, minWidth: 0, gap: designTokens.space.xxs },
  eyebrow: {
    color: colors.muted,
    fontSize: designTokens.typography.secondarySize,
    letterSpacing: 0.8,
    fontWeight: '700',
  },
  title: {
    color: colors.primary,
    fontSize: designTokens.typography.headingMobile,
    lineHeight: 34,
    fontWeight: '600',
  },
  banners: {
    gap: designTokens.space.sm,
  },
  button: {
    borderRadius: designTokens.radius.button,
  },
  visitsButton: {
    borderRadius: designTokens.radius.button,
    borderColor: colors.border,
  },
  buttonContent: {
    minHeight: MENU_BUTTON_HEIGHT,
    flexDirection: 'row-reverse',
  },
  buttonLabel: {
    fontSize: MENU_LABEL_SIZE,
    lineHeight: 22,
    fontWeight: '700',
    letterSpacing: 0,
  },
});
