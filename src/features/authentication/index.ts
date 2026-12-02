/**
 * Public surface of the authentication feature; other features import only from here.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export { EmailCodeScreen } from './presentation/screens/email-code-screen';
export { EmailSignInScreen } from './presentation/screens/email-sign-in-screen';
export { RegistrationScreen } from './presentation/screens/registration-screen';
export { ConfigurationErrorScreen } from './presentation/screens/configuration-error-screen';
export { getAuthenticatedHttpClient } from './presentation/authenticated-http';
export { LaunchGate } from './presentation/screens/launch-screen';
export { hideNativeSplash, keepNativeSplash } from './presentation/native-splash';
export { PinSetupScreen } from './presentation/screens/pin-setup-screen';
export { PinUnlockScreen } from './presentation/screens/pin-unlock-screen';
export { AppIcon } from './presentation/components/auth-branding';
export { ReauthBanner } from './presentation/components/reauth-banner';
export { isRouteAllowed } from './presentation/routes';
export { useAuthBootstrap } from './presentation/hooks/use-auth-bootstrap';
export { useAuthStore } from './presentation/auth-store';
export { useBackgroundLock } from './presentation/hooks/use-background-lock';
export { useLogout } from './presentation/hooks/use-logout';
export { useSessionSync } from './presentation/hooks/use-session-sync';
