/**
 * Guide and information tabs. Their content is not defined yet, so both say
 * "Próximamente"; the information tab holds the logout for now.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { ReactElement, ReactNode } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, designTokens } from '../../../core/theme';
import { Notice } from '../../../shared/components/notice';
import { useLogout } from '../../authentication';
import { UPCOMING_MESSAGE } from './home-screen';

// Cerrar sesión borra la base local: lo que no llegó al servidor se pierde.
const confirmPendingSync = (pendingItems: number): Promise<boolean> =>
  new Promise((resolve) =>
    Alert.alert(
      'Hay cambios sin sincronizar',
      `Tienes ${pendingItems} cambios que aún no llegan al servidor. Si cierras sesión se perderán.`,
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Cerrar sesión', style: 'destructive', onPress: () => resolve(true) },
      ],
    ),
  );

const UpcomingScreen = ({
  title,
  children,
}: {
  readonly title: string;
  readonly children?: ReactNode;
}): ReactElement => {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.root, { paddingTop: insets.top + 24 }]}>
      <View style={styles.body}>
        <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        <Text variant="bodyLarge" style={styles.upcoming}>
          {UPCOMING_MESSAGE}
        </Text>
      </View>
      {children}
    </View>
  );
};

export const GuideScreen = (): ReactElement => <UpcomingScreen title="Guía" />;

export const InformationScreen = (): ReactElement => {
  const { logout, errorMessage, isSigningOut } = useLogout(confirmPendingSync);

  return (
    <UpcomingScreen title="Información">
      {/* Provisional: el diseño no ubica "Cerrar sesión"; vive aquí hasta que se defina. */}
      <View style={styles.actions}>
        {errorMessage ? <Notice message={errorMessage} inline /> : null}
        <Button
          mode="outlined"
          onPress={() => void logout()}
          loading={isSigningOut}
          disabled={isSigningOut}
          textColor={colors.authAction}
          style={styles.button}
          contentStyle={styles.buttonContent}
          accessibilityRole="button"
          accessibilityLabel="Cerrar sesión"
        >
          Cerrar sesión
        </Button>
      </View>
    </UpcomingScreen>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.authBackground,
    paddingHorizontal: designTokens.space.lg,
    paddingBottom: designTokens.space.lg,
  },
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  title: {
    color: colors.authAction,
    fontWeight: '700',
    textAlign: 'center',
  },
  upcoming: {
    color: colors.authPlaceholder,
    textAlign: 'center',
  },
  actions: {
    gap: 12,
  },
  button: {
    borderRadius: designTokens.radius.button,
    borderColor: colors.authAction,
  },
  buttonContent: {
    minHeight: 48,
  },
});
