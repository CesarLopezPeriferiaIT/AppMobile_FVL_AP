/**
 * Controlled screen shown when the app configuration is invalid. It names the
 * variable to fix and never shows its value.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { Stack } from 'expo-router';
import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';

import { errorMessage } from '../../../../core/errors/error-catalog';
import { colors, designTokens } from '../../../../core/theme';
import { GradientHeader } from '../../../../shared/components/gradient-header';
import { Notice } from '../../../../shared/components/notice';
import { useAuthStore } from '../auth-store';

export const ConfigurationErrorScreen = (): ReactElement => {
  const variable = useAuthStore((state) => state.misconfiguredVariable);

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ statusBarStyle: 'light' }} />
      <GradientHeader topSpacing={32} style={styles.header}>
        <Text variant="headlineMedium" style={styles.title} accessibilityRole="header">
          Configuración inválida
        </Text>
      </GradientHeader>
      <View style={styles.body}>
        <Notice message={errorMessage('N-16')} />
        {variable ? (
          <Text variant="bodyLarge" style={styles.text}>
            Revise la variable <Text style={styles.variable}>{variable}</Text> en el archivo .env y
            reinicie Metro con npx expo start -c.
          </Text>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    paddingBottom: designTokens.space.xxl,
    gap: designTokens.space.xs,
  },
  title: {
    color: colors.onPrimary,
    fontFamily: designTokens.typography.bodyBold,
  },
  body: {
    padding: designTokens.space.xl,
    gap: designTokens.space.md,
  },
  text: {
    color: colors.text,
  },
  variable: {
    color: colors.text,
    fontFamily: designTokens.typography.bodyBold,
  },
});
