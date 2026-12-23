/**
 * Friendly screen shown when an unexpected error breaks the interface. It
 * never shows technical details and offers to restart the app.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { MaterialCommunityIcons } from '@expo/vector-icons';
import { reloadAppAsync } from 'expo';
import { useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Button } from '../../shared/components/app-button';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, designTokens } from '../../core/theme';

export type AppErrorScreenProps = {
  // Plan B si el sistema no permite recargar: volver a montar la pantalla que falló.
  readonly onRetry: () => void;
  readonly reload?: () => Promise<void>;
};

export const AppErrorScreen = ({
  onRetry,
  reload = () => reloadAppAsync(),
}: AppErrorScreenProps): ReactElement => {
  const [isRestarting, setIsRestarting] = useState(false);

  const restart = (): void => {
    setIsRestarting(true);
    reload().catch(() => {
      setIsRestarting(false);
      onRetry();
    });
  };

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.body}>
        <MaterialCommunityIcons
          name="alert-circle-outline"
          size={56}
          color={colors.primaryDark}
          importantForAccessibility="no"
        />
        <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">
          Algo salió mal
        </Text>
        <Text variant="bodyLarge" style={styles.text}>
          La app tuvo un problema inesperado. Reiníciala para seguir usándola.
        </Text>
      </View>
      <Button
        mode="contained"
        onPress={restart}
        loading={isRestarting}
        disabled={isRestarting}
        accessibilityLabel="Reiniciar la app"
      >
        Reiniciar la app
      </Button>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'space-between',
    padding: designTokens.space.xl,
    backgroundColor: colors.background,
  },
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: designTokens.space.md,
  },
  title: {
    color: colors.text,
    textAlign: 'center',
  },
  text: {
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
