/**
 * Pure rules for the sign in email. The only filter is a real address
 * structure; whether it exists is verified by the backend.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export type EmailIssue = 'required' | 'invalid';

const MAX_EMAIL_LENGTH = 254;
const MAX_LOCAL_PART_LENGTH = 64;
const LOCAL_PART_CHARS = /^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+$/;
const DOMAIN_LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const TOP_LEVEL_DOMAIN = /^[a-z]{2,}$/;

export const normalizeEmail = (raw: string): string => raw.trim().toLowerCase();

const hasValidDots = (value: string): boolean =>
  !value.startsWith('.') && !value.endsWith('.') && !value.includes('..');

const isValidLocalPart = (local: string): boolean =>
  local.length > 0 &&
  local.length <= MAX_LOCAL_PART_LENGTH &&
  LOCAL_PART_CHARS.test(local) &&
  hasValidDots(local);

const isValidDomain = (domain: string): boolean => {
  if (!hasValidDots(domain)) {
    return false;
  }
  const labels = domain.split('.');
  const topLevel = labels[labels.length - 1] ?? '';
  return (
    labels.length >= 2 &&
    labels.every((label) => DOMAIN_LABEL.test(label)) &&
    TOP_LEVEL_DOMAIN.test(topLevel)
  );
};

export const isValidEmail = (email: string): boolean => {
  if (email.length === 0 || email.length > MAX_EMAIL_LENGTH || /\s/.test(email)) {
    return false;
  }
  const parts = email.split('@');
  if (parts.length !== 2) {
    return false;
  }
  const [local = '', domain = ''] = parts;
  return isValidLocalPart(local) && isValidDomain(domain);
};

export const getEmailIssue = (normalizedEmail: string): EmailIssue | null => {
  if (normalizedEmail.length === 0) {
    return 'required';
  }
  return isValidEmail(normalizedEmail) ? null : 'invalid';
};
