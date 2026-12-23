/**
 * Expo configuration. Everything that changes per app comes from
 * src/core/theme/brand.ts; the deep-link scheme reuses the reverse-domain
 * bundle id, never a generic one like myapp://.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { existsSync } from 'node:fs';

import type { ConfigContext, ExpoConfig } from 'expo/config';

import { brand } from './src/core/theme/brand.ts';
import { designTokens } from './src/core/theme/design-tokens.ts';

// Firebase (App Distribution): google-services.json del proyecto fvl-ap para el paquete co.fvl.ap.
// No se versiona; cada equipo o pipeline lo deja en la raíz de la app o indica su ruta en
// GOOGLE_SERVICES_JSON. Si no existe, la app se construye igual, sin configuración de Firebase.
const googleServicesFile = process.env.GOOGLE_SERVICES_JSON ?? './google-services.json';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: brand.appName,
  slug: brand.slug,
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  scheme: brand.bundleId,
  ios: {
    supportsTablet: true,
    bundleIdentifier: brand.bundleId,
  },
  android: {
    package: brand.bundleId,
    ...(existsSync(googleServicesFile) ? { googleServicesFile } : {}),
    adaptiveIcon: {
      backgroundColor: brand.androidIconBackground,
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    // Colores del calendario y el reloj de Android; el sistema los dibuja y solo se fijan al compilar.
    [
      '@react-native-community/datetimepicker',
      {
        android: {
          datePicker: {
            colorAccent: { light: designTokens.brand.secondary },
            textColorPrimary: { light: designTokens.brand.text },
            textColorPrimaryInverse: { light: designTokens.brand.primary },
          },
          timePicker: {
            headerBackground: { light: designTokens.brand.primary },
            numbersSelectorColor: { light: designTokens.brand.secondary },
          },
        },
      },
    ],
    // Cifra la base local (SQLCipher); sin esto la app se niega a abrirla en lugar de guardar en claro.
    ['expo-sqlite', { useSQLCipher: true }],
    [
      'expo-splash-screen',
      {
        image: './assets/splash-icon.png',
        imageWidth: 200,
        resizeMode: 'contain',
        backgroundColor: brand.splashBackground,
      },
    ],
  ],
});
