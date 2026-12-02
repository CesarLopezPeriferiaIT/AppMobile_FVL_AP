/**
 * Registration screen logic: combines catalogs, form fields and consents, validates on submit
 * and sends the registration.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import { errorMessage } from '../../../../core/errors/error-catalog';
import { getEmailIssue, normalizeEmail } from '../../domain/credentials-rules';
import {
  missingRegistrationFields,
  type Department,
  type Municipality,
  type Registration,
  type RegistrationField,
  type Role,
} from '../../domain/registration';
import { getAuthServices } from '../../infrastructure/auth-services';
import { toErrorMessage } from '../error-messages';
import { useRegistrationCatalogs } from './use-registration-catalogs';
import { useRegistrationConsents } from './use-registration-consents';

const FIELD_MESSAGES: Readonly<Record<RegistrationField, string>> = {
  email: errorMessage('EX-02'),
  role: errorMessage('N-22'),
  department: errorMessage('N-23'),
  municipality: errorMessage('N-24'),
  terms: errorMessage('EX-24'),
  dataAuthorization: errorMessage('N-25'),
};

type FieldErrors = Partial<Record<RegistrationField, string>>;

const fieldErrorsOf = (fields: readonly RegistrationField[]): FieldErrors =>
  Object.fromEntries(fields.map((field) => [field, FIELD_MESSAGES[field]]));

export type RegistrationController = {
  readonly email: string;
  readonly emailError: string | null;
  readonly roleError: string | null;
  readonly departmentError: string | null;
  readonly municipalityError: string | null;
  readonly dataAuthorizationError: string | null;
  readonly roles: readonly Role[];
  readonly departments: readonly Department[];
  readonly municipalities: readonly Municipality[];
  readonly roleCode: number | null;
  readonly departmentCode: string | null;
  readonly municipalityCode: string | null;
  readonly isLoadingCatalogs: boolean;
  readonly isLoadingMunicipalities: boolean;
  readonly catalogError: string | null;
  readonly termsAccepted: boolean;
  readonly termsError: string | null;
  readonly dataAuthorized: boolean;
  readonly formError: string | null;
  readonly isSubmitting: boolean;
  readonly setEmail: (value: string) => void;
  readonly onEmailBlur: () => void;
  readonly selectRole: (code: number) => void;
  readonly selectDepartment: (code: string) => void;
  readonly selectMunicipality: (code: string) => void;
  readonly toggleTerms: () => void;
  readonly toggleDataAuthorization: () => void;
  readonly acceptTerms: () => void;
  readonly acceptDataAuthorization: () => void;
  readonly retryCatalogs: () => void;
  readonly submit: () => void;
  readonly returnToSignIn: () => void;
};

export const useRegistration = (): RegistrationController => {
  const [email, setEmailValue] = useState('');
  const [roleCode, setRoleCode] = useState<number | null>(null);
  const [departmentCode, setDepartmentCode] = useState<string | null>(null);
  const [municipalityCode, setMunicipalityCode] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fieldChanged = useCallback((field: RegistrationField): void => {
    setFormError(null);
    setFieldErrors(({ [field]: _cleared, ...rest }) => rest);
  }, []);

  const catalogs = useRegistrationCatalogs();
  const consents = useRegistrationConsents(fieldChanged);
  const { termsAccepted, dataAuthorized } = consents;

  const normalizedEmail = normalizeEmail(email);
  const emailIsValid = getEmailIssue(normalizedEmail) === null;
  const registration = useMemo<Registration | null>(
    () =>
      roleCode !== null && departmentCode !== null && municipalityCode !== null
        ? {
            email: normalizedEmail,
            termsAccepted: termsAccepted && dataAuthorized,
            roleCode,
            departmentCode,
            municipalityCode,
          }
        : null,
    [dataAuthorized, departmentCode, municipalityCode, normalizedEmail, roleCode, termsAccepted],
  );

  const submit = useCallback((): void => {
    if (isSubmitting) {
      return;
    }
    const missing = missingRegistrationFields({
      emailIsValid,
      roleCode,
      departmentCode,
      municipalityCode,
      termsAccepted,
      dataAuthorized,
    });
    setFieldErrors(fieldErrorsOf(missing));
    if (missing.length > 0 || registration === null) {
      return;
    }
    setFormError(null);
    setIsSubmitting(true);
    getAuthServices()
      .registerAccount(registration)
      .then(() => {
        router.push({
          pathname: '/email-code',
          params: { email: registration.email, mode: 'register' },
        });
      })
      .catch((error: unknown) => {
        setFormError(toErrorMessage(error, errorMessage('N-10'), 'EX-05'));
      })
      .finally(() => setIsSubmitting(false));
  }, [
    dataAuthorized,
    departmentCode,
    emailIsValid,
    isSubmitting,
    municipalityCode,
    registration,
    roleCode,
    termsAccepted,
  ]);

  return {
    email,
    emailError: fieldErrors.email ?? null,
    roleError: fieldErrors.role ?? null,
    departmentError: fieldErrors.department ?? null,
    municipalityError: fieldErrors.municipality ?? null,
    dataAuthorizationError: fieldErrors.dataAuthorization ?? null,
    roles: catalogs.roles,
    departments: catalogs.departments,
    municipalities: catalogs.municipalities,
    roleCode,
    departmentCode,
    municipalityCode,
    isLoadingCatalogs: catalogs.isLoadingCatalogs,
    isLoadingMunicipalities: catalogs.isLoadingMunicipalities,
    catalogError: catalogs.catalogError,
    termsAccepted,
    termsError: fieldErrors.terms ?? null,
    dataAuthorized,
    formError,
    isSubmitting,
    setEmail: (value) => {
      setEmailValue(value);
      fieldChanged('email');
    },
    onEmailBlur: () => setEmailValue((current) => normalizeEmail(current)),
    selectRole: (code) => {
      setRoleCode(code);
      fieldChanged('role');
    },
    selectDepartment: (code) => {
      fieldChanged('department');
      if (code === departmentCode) {
        return;
      }
      setDepartmentCode(code);
      setMunicipalityCode(null);
      catalogs.loadMunicipalities(code);
    },
    selectMunicipality: (code) => {
      setMunicipalityCode(code);
      fieldChanged('municipality');
    },
    toggleTerms: consents.toggleTerms,
    toggleDataAuthorization: consents.toggleDataAuthorization,
    acceptTerms: consents.acceptTerms,
    acceptDataAuthorization: consents.acceptDataAuthorization,
    retryCatalogs: () => catalogs.retry(departmentCode),
    submit,
    returnToSignIn: () => router.back(),
  };
};
