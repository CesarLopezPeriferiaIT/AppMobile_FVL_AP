/**
 * State of the two registration consents (terms and personal data authorization), toggled
 * by their checkbox or accepted from their dialog.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { useState } from 'react';

export type ConsentField = 'terms' | 'dataAuthorization';

export type RegistrationConsents = {
  readonly termsAccepted: boolean;
  readonly dataAuthorized: boolean;
  readonly toggleTerms: () => void;
  readonly toggleDataAuthorization: () => void;
  readonly acceptTerms: () => void;
  readonly acceptDataAuthorization: () => void;
};

export const useRegistrationConsents = (
  onChange: (field: ConsentField) => void,
): RegistrationConsents => {
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [dataAuthorized, setDataAuthorized] = useState(false);

  return {
    termsAccepted,
    dataAuthorized,
    toggleTerms: () => {
      setTermsAccepted((accepted) => !accepted);
      onChange('terms');
    },
    toggleDataAuthorization: () => {
      setDataAuthorized((authorized) => !authorized);
      onChange('dataAuthorization');
    },
    acceptTerms: () => {
      setTermsAccepted(true);
      onChange('terms');
    },
    acceptDataAuthorization: () => {
      setDataAuthorized(true);
      onChange('dataAuthorization');
    },
  };
};
