/**
 * Digit buffer of the PIN pad. With automatic submit the PIN is handed over
 * once on the last digit and the buffer is emptied, so it is not kept in
 * state. Without it the digits wait, at most PIN_LENGTH, until submit() hands
 * them over and empties the buffer.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { useCallback, useState } from 'react';

import { PIN_LENGTH } from '../../domain/pin-rules';

export type PinInput = {
  readonly length: number;
  readonly isComplete: boolean;
  readonly pressDigit: (digit: string) => void;
  readonly deleteDigit: () => void;
  readonly clear: () => void;
  readonly submit: () => void;
};

export const usePinInput = (
  onComplete: (pin: string) => void,
  disabled: boolean,
  autoSubmit = true,
): PinInput => {
  const [digits, setDigits] = useState('');

  const pressDigit = useCallback(
    (digit: string): void => {
      if (disabled || !/^\d$/.test(digit) || digits.length >= PIN_LENGTH) {
        return;
      }
      const next = digits + digit;
      if (autoSubmit && next.length === PIN_LENGTH) {
        setDigits('');
        onComplete(next);
        return;
      }
      setDigits(next);
    },
    [autoSubmit, digits, disabled, onComplete],
  );

  const submit = useCallback((): void => {
    if (disabled || digits.length !== PIN_LENGTH) {
      return;
    }
    setDigits('');
    onComplete(digits);
  }, [digits, disabled, onComplete]);

  const deleteDigit = useCallback((): void => setDigits((current) => current.slice(0, -1)), []);
  const clear = useCallback((): void => setDigits(''), []);

  return {
    length: digits.length,
    isComplete: digits.length === PIN_LENGTH,
    pressDigit,
    deleteDigit,
    clear,
    submit,
  };
};
