/**
 * Tests for the fields a registration draft is still missing.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  missingRegistrationFields,
  type RegistrationDraft,
} from '../../../../src/features/authentication/domain/registration';

const COMPLETE: RegistrationDraft = {
  emailIsValid: true,
  roleCode: 1,
  departmentCode: '76',
  municipalityCode: '76001',
  termsAccepted: true,
  dataAuthorized: true,
};

describe('missingRegistrationFields', () => {
  it('finds nothing missing in a complete draft', () => {
    expect(missingRegistrationFields(COMPLETE)).toEqual([]);
  });

  it('lists every missing field in the form order', () => {
    expect(
      missingRegistrationFields({
        emailIsValid: false,
        roleCode: null,
        departmentCode: null,
        municipalityCode: null,
        termsAccepted: false,
        dataAuthorized: false,
      }),
    ).toEqual(['email', 'role', 'department', 'municipality', 'terms', 'dataAuthorization']);
  });

  it.each([
    ['email', { emailIsValid: false }],
    ['role', { roleCode: null }],
    ['department', { departmentCode: null }],
    ['municipality', { municipalityCode: null }],
    ['terms', { termsAccepted: false }],
    ['dataAuthorization', { dataAuthorized: false }],
  ] as const)('reports only %s when it is the one missing', (field, patch) => {
    expect(missingRegistrationFields({ ...COMPLETE, ...patch })).toEqual([field]);
  });
});
