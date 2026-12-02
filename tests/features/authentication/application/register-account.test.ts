/**
 * Tests for the registration and email confirmation use cases.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  confirmEmail,
  registerAccount,
} from '../../../../src/features/authentication/application/register-account';
import { EMAIL_CODE_POLICY } from '../../../../src/features/authentication/domain/email-code-policy';

const COMPLETE = {
  email: ' Ana@Ejemplo.TEST ',
  termsAccepted: true,
  roleCode: 1,
  departmentCode: '76',
  municipalityCode: '76001',
};

describe('registerAccount', () => {
  it('sends the registration with the normalized email', async () => {
    const register = jest.fn(async () => undefined);
    await registerAccount({ registration: { register } })(COMPLETE);
    expect(register).toHaveBeenCalledWith({ ...COMPLETE, email: 'ana@ejemplo.test' });
  });

  it.each([
    ['without terms', { termsAccepted: false }],
    ['with an invalid email', { email: 'ana@ejemplo' }],
    ['without role', { roleCode: 0 }],
    ['without department', { departmentCode: '' }],
    ['with a municipality of another department', { municipalityCode: '05001' }],
  ])('rejects a registration %s without calling the backend', async (_label, patch) => {
    const register = jest.fn(async () => undefined);
    await expect(
      registerAccount({ registration: { register } })({ ...COMPLETE, ...patch }),
    ).rejects.toMatchObject({ code: 'invalid-input' });
    expect(register).not.toHaveBeenCalled();
  });
});

describe('confirmEmail', () => {
  it('sends the normalized email and code', async () => {
    const confirm = jest.fn(async () => undefined);
    await confirmEmail({ registration: { confirmEmail: confirm }, policy: EMAIL_CODE_POLICY })(
      ' Ana@Ejemplo.TEST ',
      ' 123456 ',
    );
    expect(confirm).toHaveBeenCalledWith('ana@ejemplo.test', '123456');
  });

  it('rejects a code with the wrong format without calling the backend', async () => {
    const confirm = jest.fn(async () => undefined);
    await expect(
      confirmEmail({ registration: { confirmEmail: confirm }, policy: EMAIL_CODE_POLICY })(
        'ana@ejemplo.test',
        '12345',
      ),
    ).rejects.toMatchObject({ code: 'invalid-input' });
    expect(confirm).not.toHaveBeenCalled();
  });
});
