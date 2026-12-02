/**
 * PIN creation in two entries: the PIN is typed and then confirmed. Only when
 * both match it is handed to the use case and dropped; otherwise it starts over.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { useCallback, useRef, useState } from 'react';

import { isSimplePin } from '../../domain/pin-rules';
import { securityPolicy } from '../../domain/security-policy';
import { getAuthServices } from '../../infrastructure/auth-services';
import { PIN_MESSAGES, toUnexpectedMessage } from '../auth-messages';
import { useAuthStore } from '../auth-store';
import { usePinInput, type PinInput } from './use-pin-input';

export type PinSetupStep = 'create' | 'confirm';

export type PinSetupController = PinInput & {
  readonly step: PinSetupStep;
  readonly message: string | null;
  readonly isSaving: boolean;
};

export const usePinSetup = (): PinSetupController => {
  const setStatus = useAuthStore((state) => state.setStatus);
  const [step, setStep] = useState<PinSetupStep>('create');
  const [message, setMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const firstPin = useRef<string | null>(null);

  const restart = useCallback((reason: string): void => {
    firstPin.current = null;
    setStep('create');
    setMessage(reason);
  }, []);

  const save = useCallback(
    async (pin: string): Promise<void> => {
      setIsSaving(true);
      try {
        const outcome = await getAuthServices().enrollPin(pin);
        if (outcome.kind === 'rejected') {
          restart(PIN_MESSAGES.format);
          return;
        }
        if (outcome.kind === 'too-simple') {
          restart(PIN_MESSAGES.tooSimple);
          return;
        }
        setStatus('authenticated');
      } catch (error) {
        restart(toUnexpectedMessage(error));
      } finally {
        setIsSaving(false);
      }
    },
    [restart, setStatus],
  );

  const onComplete = useCallback(
    (pin: string): void => {
      if (firstPin.current === null) {
        if (isSimplePin(pin, securityPolicy.simplePinPatterns)) {
          restart(PIN_MESSAGES.tooSimple);
          return;
        }
        firstPin.current = pin;
        setStep('confirm');
        setMessage(null);
        return;
      }
      const matches = firstPin.current === pin;
      firstPin.current = null;
      if (!matches) {
        restart(PIN_MESSAGES.mismatch);
        return;
      }
      void save(pin);
    },
    [restart, save],
  );

  const input = usePinInput(onComplete, isSaving);
  return { ...input, step, message, isSaving };
};
