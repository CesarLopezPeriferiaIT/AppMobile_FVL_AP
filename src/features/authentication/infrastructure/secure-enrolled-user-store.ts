/**
 * Persists the enrolled user (id, email, name, account status) and the last
 * server validation in the secure store, so the app works without network.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { isRecord } from '../../../core/network/api-envelope';
import { asStorageError, type SecureStorage } from '../../../core/storage/secure-storage';
import type { EnrolledUser, EnrolledUserStore } from '../application/ports';
import { isAccountStatus } from '../domain/account-rules';

const ENROLLED_USER_KEY = 'fvl.auth.enrolled-user';

const parseEnrolledUser = (raw: string): EnrolledUser | null => {
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || typeof data.lastServerValidationAt !== 'number') {
      return null;
    }
    const { user } = data;
    if (
      !isRecord(user) ||
      typeof user.id !== 'string' ||
      typeof user.email !== 'string' ||
      !(typeof user.name === 'string' || user.name === null) ||
      !isAccountStatus(user.accountStatus)
    ) {
      return null;
    }
    return {
      user: { id: user.id, email: user.email, name: user.name, accountStatus: user.accountStatus },
      lastServerValidationAt: data.lastServerValidationAt,
    };
  } catch {
    return null;
  }
};

export const createSecureEnrolledUserStore = (storage: SecureStorage): EnrolledUserStore => ({
  load: async () => {
    try {
      const raw = await storage.getItem(ENROLLED_USER_KEY);
      return raw === null ? null : parseEnrolledUser(raw);
    } catch (error) {
      throw asStorageError(error);
    }
  },
  save: async (enrolled) => {
    try {
      await storage.setItem(ENROLLED_USER_KEY, JSON.stringify(enrolled));
    } catch (error) {
      throw asStorageError(error);
    }
  },
  clear: async () => {
    try {
      await storage.deleteItem(ENROLLED_USER_KEY);
    } catch (error) {
      throw asStorageError(error);
    }
  },
});
