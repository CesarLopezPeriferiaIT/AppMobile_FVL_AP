/**
 * Root layout: restores the session, guards each route by session status and catches
 * unexpected render errors with a friendly screen.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { useFonts } from 'expo-font';
import { useEffect, type ReactElement } from 'react';
import { PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { paperTheme } from '../src/core/theme';
import { AppErrorScreen } from '../src/shared/components/app-error-screen';
import { OfflineIndicator } from '../src/shared/components/offline-indicator';
import {
  hideNativeSplash,
  isRouteAllowed,
  keepNativeSplash,
  useAuthBootstrap,
  useAuthStore,
  useBackgroundLock,
  useSessionSync,
} from '../src/features/authentication';
import { useOfflineAccess } from '../src/features/atencion-parto/presentation/use-offline-access';
import { useRuleRefreshOnLogin } from '../src/features/atencion-parto/presentation/use-rule-refresh-on-login';

keepNativeSplash();

// Expo Router lo monta en lugar del layout cuando algo falla al renderizar: los proveedores se repiten aquí.
export function ErrorBoundary({ retry }: ErrorBoundaryProps): ReactElement {
  useEffect(hideNativeSplash, []);
  return (
    <SafeAreaProvider>
      <PaperProvider theme={paperTheme}>
        <AppErrorScreen onRetry={() => retry().catch(() => undefined)} />
      </PaperProvider>
    </SafeAreaProvider>
  );
}

export default function RootLayout(): ReactElement {
  useAuthBootstrap();
  useBackgroundLock();
  useSessionSync();
  // Motor de reglas: se actualiza desde la BD justo después de cada login exitoso con conexión.
  useRuleRefreshOnLogin();
  // Después de las reglas: permiso para iniciar visitas sin conexión y envío de lo pendiente.
  useOfflineAccess();
  const status = useAuthStore((state) => state.status);
  const [fontsLoaded, fontError] = useFonts({
    'Roboto-Regular': require('../assets/fonts/Roboto-Regular.ttf'),
    'Roboto-Medium': require('../assets/fonts/Roboto-Medium.ttf'),
    'Roboto-Bold': require('../assets/fonts/Roboto-Bold.ttf'),
  });

  // Respaldo: si la primera ruta no es la pantalla inicial (por ejemplo, un deep link), el splash nativo
  // se oculta igual en cuanto se conoce el estado.
  useEffect(() => {
    if (status !== 'checking' && (fontsLoaded || fontError)) {
      hideNativeSplash();
    }
  }, [status, fontsLoaded, fontError]);

  return (
    <SafeAreaProvider>
      <PaperProvider theme={paperTheme}>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Protected guard={isRouteAllowed(status, '/dashboard')}>
            <Stack.Screen name="dashboard" />
            <Stack.Screen name="atencion-parto" />
          </Stack.Protected>
          <Stack.Protected guard={isRouteAllowed(status, '/email-sign-in')}>
            <Stack.Screen name="email-sign-in" />
          </Stack.Protected>
          <Stack.Protected guard={isRouteAllowed(status, '/register')}>
            <Stack.Screen name="register" />
          </Stack.Protected>
          <Stack.Protected guard={isRouteAllowed(status, '/email-code')}>
            <Stack.Screen name="email-code" />
          </Stack.Protected>
          <Stack.Protected guard={isRouteAllowed(status, '/pin-setup')}>
            <Stack.Screen name="pin-setup" />
          </Stack.Protected>
          <Stack.Protected guard={isRouteAllowed(status, '/pin')}>
            <Stack.Screen name="pin" />
          </Stack.Protected>
          <Stack.Protected guard={isRouteAllowed(status, '/misconfigured')}>
            <Stack.Screen name="misconfigured" />
          </Stack.Protected>
        </Stack>
        <OfflineIndicator />
      </PaperProvider>
    </SafeAreaProvider>
  );
}
