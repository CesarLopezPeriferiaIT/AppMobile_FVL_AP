/**
 * Pure rules of the local PIN: format, remaining attempts and a constant-time
 * comparison of verifiers.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { MS_PER_DAY } from './time-units';

export const PIN_LENGTH = 4;

const PIN_FORMAT = new RegExp(`^\\d{${PIN_LENGTH}}$`);

export const isPinFormatValid = (pin: string): boolean => PIN_FORMAT.test(pin);

export type SimplePinPattern = 'repeated' | 'ascending' | 'descending';

const stepsOf = (pin: string): readonly number[] =>
  [...pin].slice(1).map((digit, index) => Number(digit) - Number(pin[index]));

const MATCHERS: Readonly<Record<SimplePinPattern, (steps: readonly number[]) => boolean>> = {
  repeated: (steps) => steps.every((step) => step === 0),
  ascending: (steps) => steps.every((step) => step === 1),
  descending: (steps) => steps.every((step) => step === -1),
};

export const isSimplePin = (pin: string, patterns: readonly SimplePinPattern[] | null): boolean =>
  patterns !== null && patterns.some((pattern) => MATCHERS[pattern](stepsOf(pin)));

export const isPinExpired = (
  createdAt: number,
  now: number,
  validityDays: number | null,
): boolean => validityDays !== null && now - createdAt >= validityDays * MS_PER_DAY;

export const remainingAttempts = (failedAttempts: number, maxAttempts: number): number =>
  Math.max(0, maxAttempts - failedAttempts);

// Recorre siempre ambos textos completos: el tiempo no revela cuántos caracteres coinciden.
export const constantTimeEqual = (left: string, right: string): boolean => {
  const length = Math.max(left.length, right.length);
  let difference = left.length ^ right.length;
  for (let index = 0; index < length; index += 1) {
    difference |= (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0);
  }
  return difference === 0;
};
