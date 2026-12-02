/**
 * Test helpers to open a session with the email code and store backend shaped tokens.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { SecureStorage } from '../../src/core/storage/secure-storage';
import type { AuthTokens } from '../../src/features/authentication/domain/auth-types';
import type { AuthServices } from '../../src/features/authentication/infrastructure/auth-services';
import { createSecureTokenStore } from '../../src/features/authentication/infrastructure/secure-token-store';
import { FIXTURE_EMAIL, LOGIN_CODE } from './backend-fixtures';

export const openCodeSession = async (services: AuthServices, email = FIXTURE_EMAIL) => {
  await services.requestEmailCode(email);
  return services.signInWithEmailCode({ email, code: LOGIN_CODE });
};

const backendTokens = (now: number): AuthTokens => ({
  accessToken: 'acceso-ficticio-1',
  refreshToken: 'refresh-ficticio-1',
  expiresAt: now + 900_000,
});

export const storeBackendTokens = (storage: SecureStorage, now: number): Promise<void> =>
  createSecureTokenStore(storage).save(backendTokens(now));
