/**
 * Registration types: roles, departments, municipalities and the registration request.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export type Role = {
  readonly code: number;
  readonly name: string;
};

export type Department = {
  readonly code: string;
  readonly name: string;
};

export type Municipality = {
  readonly code: string;
  readonly name: string;
  readonly departmentCode: string;
};

export type Registration = {
  readonly email: string;
  readonly termsAccepted: boolean;
  readonly roleCode: number;
  readonly departmentCode: string;
  readonly municipalityCode: string;
};

export type RegistrationField =
  'email' | 'role' | 'department' | 'municipality' | 'terms' | 'dataAuthorization';

export type RegistrationDraft = {
  readonly emailIsValid: boolean;
  readonly roleCode: number | null;
  readonly departmentCode: string | null;
  readonly municipalityCode: string | null;
  readonly termsAccepted: boolean;
  readonly dataAuthorized: boolean;
};

const FIELD_CHECKS: readonly (readonly [
  RegistrationField,
  (draft: RegistrationDraft) => boolean,
])[] = [
  ['email', (draft) => draft.emailIsValid],
  ['role', (draft) => draft.roleCode !== null],
  ['department', (draft) => draft.departmentCode !== null],
  ['municipality', (draft) => draft.municipalityCode !== null],
  ['terms', (draft) => draft.termsAccepted],
  ['dataAuthorization', (draft) => draft.dataAuthorized],
];

export const missingRegistrationFields = (draft: RegistrationDraft): readonly RegistrationField[] =>
  FIELD_CHECKS.filter(([, isValid]) => !isValid(draft)).map(([field]) => field);
