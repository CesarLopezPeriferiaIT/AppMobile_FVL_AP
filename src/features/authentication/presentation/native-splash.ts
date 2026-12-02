/**
 * Native splash control: it stays up until the branded launch screen has been
 * laid out, so there is no blank frame between both.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import * as SplashScreen from 'expo-splash-screen';

// Si el módulo nativo no responde, la app sigue: el splash nativo se oculta por su cuenta.
export const keepNativeSplash = (): void => {
  SplashScreen.preventAutoHideAsync().catch(() => undefined);
};

export const hideNativeSplash = (): void => {
  SplashScreen.hideAsync().catch(() => undefined);
};
