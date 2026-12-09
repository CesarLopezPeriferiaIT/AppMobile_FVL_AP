/**
 * Home tab of the main menu: app logo, two emergency buttons and new patient, all showing a
 * brief "Próximamente" notice until their screens exist.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useState, type ReactElement } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Snackbar, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { brand, colors, designTokens } from '../../../core/theme';
import { AppIcon, ReauthBanner } from '../../authentication';
import { OutboxStatusPanel } from '../../offline';

export const UPCOMING_MESSAGE = 'Próximamente';
const NOTICE_DURATION_MS = 2000;

const MENU_BUTTON_HEIGHT = designTokens.control.minHeight;
const MENU_ICON_SIZE = 20;
const MENU_LABEL_SIZE = designTokens.typography.bodySize;
const EMERGENCY_BUTTONS_GAP = designTokens.space.sm;

type MenuIcon = (color: string) => ReactElement;

const EMERGENCIES: readonly { readonly label: string; readonly icon: MenuIcon }[] = [
  {
    label: 'Emergencia Hemorragia Anteparto',
    icon: (color) => (
      <MaterialCommunityIcons name="heart-pulse" size={MENU_ICON_SIZE} color={color} />
    ),
  },
  {
    label: 'Emergencia Prolapso de Cordón',
    icon: (color) => <Feather name="activity" size={MENU_ICON_SIZE} color={color} />,
  },
];

const EmergencyButton = ({
  label,
  icon,
  onPress,
}: {
  readonly label: string;
  readonly icon: MenuIcon;
  readonly onPress: () => void;
}): ReactElement => (
  <Button
    mode="contained"
    onPress={onPress}
    icon={({ color }) => icon(color)}
    buttonColor={colors.critical}
    textColor={colors.authOnAction}
    style={styles.emergencyButton}
    contentStyle={styles.buttonContent}
    labelStyle={styles.buttonLabel}
    accessibilityRole="button"
    accessibilityLabel={`Botón de emergencia, ${label}`}
    accessibilityHint="Solicita ayuda de emergencia"
  >
    {label}
  </Button>
);

export const HomeScreen = (): ReactElement => {
  const insets = useSafeAreaInsets();
  const [isNoticeVisible, setNoticeVisible] = useState(false);
  const showUpcoming = useCallback((): void => setNoticeVisible(true), []);
  const hideUpcoming = useCallback((): void => setNoticeVisible(false), []);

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

        <View style={styles.emergencyCard}>
          <Text style={styles.question}>¿Necesita ayuda de emergencia?</Text>
          <Text style={styles.hint}>Solo oprime el botón</Text>
          <View style={styles.emergencyButtons}>
            {EMERGENCIES.map((emergency) => (
              <EmergencyButton
                key={emergency.label}
                label={emergency.label}
                icon={emergency.icon}
                onPress={showUpcoming}
              />
            ))}
          </View>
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
      <Snackbar
        visible={isNoticeVisible}
        onDismiss={hideUpcoming}
        duration={NOTICE_DURATION_MS}
        style={styles.snackbar}
      >
        {UPCOMING_MESSAGE}
      </Snackbar>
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
  emergencyCard: {
    gap: designTokens.space.xs,
    padding: designTokens.space.md,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: designTokens.radius.card,
  },
  question: {
    color: colors.text,
    fontSize: 20,
    lineHeight: 27,
    fontWeight: '700',
  },
  hint: {
    color: colors.muted,
    fontSize: designTokens.typography.bodySize,
    marginBottom: designTokens.space.xxs,
  },
  emergencyButtons: {
    gap: EMERGENCY_BUTTONS_GAP,
  },
  banners: {
    gap: designTokens.space.sm,
  },
  button: {
    borderRadius: designTokens.radius.button,
  },
  emergencyButton: {
    borderRadius: designTokens.radius.button,
    margin: 0,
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
  snackbar: {
    backgroundColor: colors.primary,
  },
});
