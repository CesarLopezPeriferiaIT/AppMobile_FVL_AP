/**
 * Unlocking with the PIN: hands it to the use case, keeps only the typed length and offers
 * the "Usar correo" shortcut when online.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { useCallback, useState } from 'react';

import { createAppError } from '../../../../core/errors/app-error';
import { errorMessage } from '../../../../core/errors/error-catalog';
import { useIsOffline } from '../../../../shared/hooks/use-is-offline';
import { getAuthServices } from '../../infrastructure/auth-services';
import { toUnexpectedMessage, wrongPinMessage } from '../auth-messages';
import { useAuthStore } from '../auth-store';
import { toErrorMessage } from '../error-messages';
import { usePinInput, type PinInput } from './use-pin-input';

const USE_EMAIL_MESSAGE = errorMessage('N-15');

export type PinUnlockController = PinInput & {
  readonly message: string | null;
  readonly isVerifying: boolean;
  readonly isWrongPin: boolean;
  readonly remainingAttempts: number | null;
  readonly useEmail: () => void;
};

export const usePinUnlock = (): PinUnlockController => {
  const setStatus = useAuthStore((state) => state.setStatus);
  const openLogin = useAuthStore((state) => state.openLogin);
  const [message, setMessage] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isWrongPin, setIsWrongPin] = useState(false);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);

  const verify = useCallback(
    async (pin: string): Promise<void> => {
      setIsVerifying(true);
      setMessage(null);
      setIsWrongPin(false);
      setRemainingAttempts(null);
      try {
        const outcome = await getAuthServices().unlockWithPin(pin);
        switch (outcome.kind) {
          case 'unlocked':
            setStatus('authenticated');
            return;
          case 'wrong':
            setIsWrongPin(true);
            setRemainingAttempts(outcome.remainingAttempts);
            setMessage(wrongPinMessage(outcome.remainingAttempts));
            return;
          case 'blocked':
            openLogin({ reason: 'pin-blocked' });
            return;
          case 'pin-expired':
            openLogin({ reason: 'pin-expired' });
            return;
          case 'offline-expired':
            openLogin({ reason: 'offline-expired' });
            return;
          case 'not-enrolled':
            openLogin();
            return;
        }
      } catch (error) {
        setMessage(toUnexpectedMessage(error));
      } finally {
        setIsVerifying(false);
      }
    },
    [openLogin, setStatus],
  );

  const onComplete = useCallback((pin: string): void => void verify(pin), [verify]);
  const input = usePinInput(onComplete, isVerifying);

  const isOffline = useIsOffline();

  const useEmail = useCallback((): void => {
    if (isOffline) {
      setMessage(toErrorMessage(createAppError('network', 'Offline'), USE_EMAIL_MESSAGE));
      return;
    }
    setMessage(null);
    openLogin({ fromPin: true });
  }, [isOffline, openLogin]);

  return {
    ...input,
    message,
    isVerifying,
    isWrongPin,
    remainingAttempts,
    useEmail,
  };
};
