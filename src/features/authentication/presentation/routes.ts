/**
 * Routes each session status may show: its landing route plus, while unauthenticated, the
 * registration and email code screens.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { AuthStatus } from '../domain/auth-types';

export type SessionRoute =
  | '/email-sign-in'
  | '/register'
  | '/email-code'
  | '/pin-setup'
  | '/pin'
  | '/dashboard'
  | '/misconfigured';

export const ROUTE_BY_STATUS: Readonly<Record<AuthStatus, SessionRoute | null>> = {
  checking: null,
  unauthenticated: '/email-sign-in',
  'pin-setup': '/pin-setup',
  locked: '/pin',
  authenticated: '/dashboard',
  misconfigured: '/misconfigured',
};

const EXTRA_ROUTES_BY_STATUS: Readonly<Partial<Record<AuthStatus, readonly SessionRoute[]>>> = {
  unauthenticated: ['/register', '/email-code'],
};

export const isRouteAllowed = (status: AuthStatus, route: SessionRoute): boolean =>
  ROUTE_BY_STATUS[status] === route || (EXTRA_ROUTES_BY_STATUS[status]?.includes(route) ?? false);
