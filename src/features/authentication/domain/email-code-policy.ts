/**
 * Format rules of the email sign in code: length, charset and local resend wait.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export type EmailCodeCharset = 'numeric' | 'alphanumeric';

export type EmailCodePolicy = {
  readonly length: number;
  readonly charset: EmailCodeCharset;
  readonly resendAfterMs: number;
};

export const EMAIL_CODE_POLICY: EmailCodePolicy = {
  length: 6,
  charset: 'numeric',
  resendAfterMs: 60_000,
};

const CHARSET_PATTERNS: Readonly<Record<EmailCodeCharset, string>> = {
  numeric: '0-9',
  alphanumeric: 'A-Z0-9',
};

export const normalizeEmailCode = (raw: string, policy: EmailCodePolicy): string => {
  const trimmed = raw.replace(/\s/g, '');
  return policy.charset === 'alphanumeric' ? trimmed.toUpperCase() : trimmed;
};

export const isEmailCodeFormatValid = (code: string, policy: EmailCodePolicy): boolean =>
  new RegExp(`^[${CHARSET_PATTERNS[policy.charset]}]{${policy.length}}$`).test(code);
