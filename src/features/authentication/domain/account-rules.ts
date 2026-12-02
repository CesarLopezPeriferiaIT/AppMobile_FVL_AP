/**
 * Account status rules: only active accounts ('A') may sign in; 'I', 'C' and
 * 'D' create neither a session nor a PIN, and any other value is rejected.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { AccountStatus } from './auth-types';

const ACCOUNT_STATUSES: readonly AccountStatus[] = ['A', 'I', 'C', 'D'];

export type AccountIssue = Exclude<AccountStatus, 'A'>;

export const isAccountStatus = (value: unknown): value is AccountStatus =>
  ACCOUNT_STATUSES.some((status) => status === value);

export const getAccountIssue = (status: AccountStatus): AccountIssue | null =>
  status === 'A' ? null : status;
