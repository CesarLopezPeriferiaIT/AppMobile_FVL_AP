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

import { brand, colors } from '../../../core/theme';
import { AppIcon, ReauthBanner } from '../../authentication';
import { OutboxStatusPanel } from '../../offline';

export const UPCOMING_MESSAGE = 'Próximamente';
const NOTICE_DURATION_MS = 2000;

const MENU_BUTTON_HEIGHT = 50;
const MENU_ICON_SIZE = 24;
const MENU_LABEL_SIZE = 18;
const EMERGENCY_BUTTONS_GAP = 16;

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
    buttonColor={colors.authError}
    textColor={colors.authOnAction}
    style={styles.button}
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
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + 24 }]}
        bounces={false}
      >
        <Text style={styles.title} accessibilityRole="header">
          {brand.title}
        </Text>
        <View style={styles.logo}>
          <AppIcon />
        </View>

        <View style={styles.emergency}>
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
          buttonColor={colors.authAction}
          textColor={colors.authOnAction}
          style={styles.button}
          contentStyle={styles.buttonContent}
          labelStyle={styles.buttonLabel}
          accessibilityRole="button"
          accessibilityLabel="Nuevo paciente"
        >
          Nuevo Paciente
        </Button>
        <Button testID="ap-open-visits" onPress={() => router.push('/atencion-parto')}>Atención al parto · Visitas</Button>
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
    backgroundColor: colors.authBackground,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingBottom: 16,
    gap: 16,
  },
  title: {
    color: colors.authAction,
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '700',
    textAlign: 'center',
  },
  logo: {
    alignItems: 'center',
  },
  emergency: {
    flex: 1,
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 24,
  },
  question: {
    color: colors.authText,
    fontSize: 22,
    lineHeight: 30,
    fontWeight: '700',
    textAlign: 'center',
  },
  hint: {
    color: colors.authPlaceholder,
    fontSize: 15,
    textAlign: 'center',
    marginBottom: 8,
  },
  emergencyButtons: {
    gap: EMERGENCY_BUTTONS_GAP,
  },
  banners: {
    gap: 12,
  },
  button: {
    borderRadius: 26,
  },
  buttonContent: {
    minHeight: MENU_BUTTON_HEIGHT,
    flexDirection: 'row-reverse',
  },
  buttonLabel: {
    fontSize: MENU_LABEL_SIZE,
    lineHeight: MENU_ICON_SIZE,
    fontWeight: '700',
    letterSpacing: 0,
  },
  snackbar: {
    backgroundColor: colors.authText,
  },
});
