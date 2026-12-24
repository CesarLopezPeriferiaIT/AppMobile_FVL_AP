/**
 * Guide and information tabs. Their content is not defined yet, so both say
 * "Próximamente"; the information tab holds the logout for now.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { useState, type ReactElement, type ReactNode } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Button } from '../../../shared/components/app-button';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, designTokens } from '../../../core/theme';
import { Notice } from '../../../shared/components/notice';
import { confirmSignOut } from '../../atencion-parto/presentation/confirm-sign-out';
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
  const [isConfirming, setIsConfirming] = useState(false);
  const isBusy = isConfirming || isSigningOut;

  const signOut = async (): Promise<void> => {
    setIsConfirming(true);
    try {
      if (await confirmSignOut()) await logout();
    } finally {
      setIsConfirming(false);
    }
  };

  return (
    <UpcomingScreen title="Información">
      {/* Provisional: el diseño no ubica "Cerrar sesión"; vive aquí hasta que se defina. */}
      <View style={styles.actions}>
        {errorMessage ? <Notice message={errorMessage} inline /> : null}
        <Button
          mode="outlined"
          onPress={() => void signOut()}
          loading={isBusy}
          disabled={isBusy}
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
    paddingHorizontal: designTokens.space.screen,
    paddingBottom: designTokens.space.lg,
  },
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: designTokens.space.xs,
  },
  title: {
    color: colors.authAction,
    fontFamily: designTokens.typography.bodyBold,
    textAlign: 'center',
  },
  upcoming: {
    color: colors.authPlaceholder,
    textAlign: 'center',
  },
  actions: {
    gap: designTokens.space.sm,
  },
});
