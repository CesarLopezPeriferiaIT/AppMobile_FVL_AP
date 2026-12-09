/**
 * Tests for the registration hook: catalogs, validation on submit and server errors.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { act, renderHook, waitFor } from '@testing-library/react-native';

import { createAppError } from '../../../../../src/core/errors/app-error';
import { errorMessage } from '../../../../../src/core/errors/error-catalog';
import type { AuthServices } from '../../../../../src/features/authentication/infrastructure/auth-services';
import { useRegistration } from '../../../../../src/features/authentication/presentation/hooks/use-registration';
import { fakeServices } from '../../../../support/fake-services';

const mockServices: { current: AuthServices } = { current: fakeServices() };
const mockRouter = { push: jest.fn(), back: jest.fn() };

jest.mock('../../../../../src/features/authentication/infrastructure/auth-services', () => ({
  getAuthServices: () => mockServices.current,
}));

jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
}));

const ROLES = [{ code: 1, name: 'Medico General' }];
const DEPARTMENTS = [
  { code: '05', name: 'Antioquia' },
  { code: '76', name: 'Valle del Cauca' },
];
const VALLE = [{ code: '76001', name: 'Cali', departmentCode: '76' }];
const ANTIOQUIA = [{ code: '05001', name: 'Medellín', departmentCode: '05' }];

const catalog = (overrides: Partial<AuthServices['catalog']> = {}): AuthServices['catalog'] => ({
  roles: jest.fn(async () => ROLES),
  departments: jest.fn(async () => DEPARTMENTS),
  municipalities: jest.fn(async (code?: string) => (code === '76' ? VALLE : ANTIOQUIA)),
  ...overrides,
});

const renderLoaded = async () => {
  const hook = await renderHook(() => useRegistration());
  await waitFor(() => expect(hook.result.current.isLoadingCatalogs).toBe(false));
  return hook;
};

const fillForm = async (result: { current: ReturnType<typeof useRegistration> }) => {
  await act(async () => {
    result.current.setEmail(' Ana@Ejemplo.TEST ');
    result.current.selectRole(1);
    result.current.selectDepartment('76');
  });
  await waitFor(() => expect(result.current.municipalities).toEqual(VALLE));
  await act(async () => result.current.selectMunicipality('76001'));
};

beforeEach(() => {
  mockServices.current = fakeServices({ catalog: catalog() });
  Object.values(mockRouter).forEach((mock) => mock.mockClear());
});

describe('useRegistration', () => {
  it('starts with the email empty and loads roles and departments', async () => {
    const { result } = await renderLoaded();
    expect(result.current.email).toBe('');
    expect(result.current.roles).toEqual(ROLES);
    expect(result.current.departments).toEqual(DEPARTMENTS);
    expect(result.current.municipalities).toEqual([]);
  });

  it('loads the municipalities of the chosen department and resets them when it changes', async () => {
    const { result } = await renderLoaded();
    await fillForm(result);
    expect(mockServices.current.catalog.municipalities).toHaveBeenCalledWith('76');
    await act(async () => result.current.selectDepartment('05'));
    expect(result.current.municipalityCode).toBeNull();
    await waitFor(() => expect(result.current.municipalities).toEqual(ANTIOQUIA));
  });

  it('ignores the municipalities of a department that is no longer chosen', async () => {
    let answerValle: (list: typeof VALLE) => void = () => undefined;
    mockServices.current = fakeServices({
      catalog: catalog({
        municipalities: jest.fn((code?: string) =>
          code === '76'
            ? new Promise<typeof VALLE>((resolve) => {
                answerValle = resolve;
              })
            : Promise.resolve(ANTIOQUIA),
        ),
      }),
    });
    const { result } = await renderLoaded();
    await act(async () => result.current.selectDepartment('76'));
    await act(async () => result.current.selectDepartment('05'));
    await waitFor(() => expect(result.current.municipalities).toEqual(ANTIOQUIA));
    await act(async () => answerValle(VALLE));
    expect(result.current.municipalities).toEqual(ANTIOQUIA);
  });

  const errorsOf = (current: ReturnType<typeof useRegistration>) => ({
    email: current.emailError,
    role: current.roleError,
    department: current.departmentError,
    municipality: current.municipalityError,
    terms: current.termsError,
    dataAuthorization: current.dataAuthorizationError,
  });

  const NO_ERRORS = {
    email: null,
    role: null,
    department: null,
    municipality: null,
    terms: null,
    dataAuthorization: null,
  };

  it('shows no error before the first submit, even with an empty form', async () => {
    const { result } = await renderLoaded();
    expect(errorsOf(result.current)).toEqual(NO_ERRORS);
    await act(async () => result.current.setEmail('ana@ejemplo'));
    expect(errorsOf(result.current)).toEqual(NO_ERRORS);
  });

  it('shows every missing field on submit, in its place, and sends nothing', async () => {
    const { result } = await renderLoaded();
    await act(async () => result.current.submit());
    expect(errorsOf(result.current)).toEqual({
      email: errorMessage('EX-02'),
      role: 'Seleccione su rol.',
      department: 'Seleccione su departamento.',
      municipality: 'Seleccione su municipio.',
      terms: 'Para usar la aplicación debe aceptar los términos y condiciones.',
      dataAuthorization:
        'Para usar la aplicación debe autorizar el tratamiento de sus datos personales.',
    });
    expect(mockServices.current.registerAccount).not.toHaveBeenCalled();
  });

  it('shows EX-02 for an email with an invalid format', async () => {
    const { result } = await renderLoaded();
    await fillForm(result);
    await act(async () => result.current.toggleTerms());
    await act(async () => result.current.toggleDataAuthorization());
    await act(async () => result.current.setEmail('ana@ejemplo'));
    await act(async () => result.current.submit());
    expect(errorsOf(result.current)).toEqual({ ...NO_ERRORS, email: errorMessage('EX-02') });
    expect(mockServices.current.registerAccount).not.toHaveBeenCalled();
  });

  it.each([
    ['terms', 'toggleTerms', 'EX-24'],
    ['dataAuthorization', 'toggleDataAuthorization', 'N-25'],
  ] as const)('never submits without %s', async (field, otherToggle, id) => {
    const { result } = await renderLoaded();
    await fillForm(result);
    const toggle = otherToggle === 'toggleTerms' ? 'toggleDataAuthorization' : 'toggleTerms';
    await act(async () => result.current[toggle]());
    await act(async () => result.current.submit());
    expect(errorsOf(result.current)).toEqual({ ...NO_ERRORS, [field]: errorMessage(id) });
    expect(mockServices.current.registerAccount).not.toHaveBeenCalled();
  });

  it('clears each error as soon as its field is corrected, and only on the next submit shows it again', async () => {
    const { result } = await renderLoaded();
    await act(async () => result.current.submit());
    await act(async () => result.current.setEmail('ana@ejemplo.test'));
    expect(result.current.emailError).toBeNull();
    await act(async () => result.current.selectRole(1));
    expect(result.current.roleError).toBeNull();
    await act(async () => result.current.selectDepartment('76'));
    expect(result.current.departmentError).toBeNull();
    expect(result.current.municipalityError).toBe('Seleccione su municipio.');
    await waitFor(() => expect(result.current.municipalities).toEqual(VALLE));
    await act(async () => result.current.selectMunicipality('76001'));
    expect(result.current.municipalityError).toBeNull();
    await act(async () => result.current.toggleTerms());
    expect(result.current.termsError).toBeNull();
    await act(async () => result.current.toggleDataAuthorization());
    expect(result.current.dataAuthorizationError).toBeNull();
    await act(async () => result.current.toggleTerms());
    expect(result.current.termsError).toBeNull();
    await act(async () => result.current.submit());
    expect(result.current.termsError).toBe(errorMessage('EX-24'));
  });

  it('registers with tyc true only with both consents and opens the code screen', async () => {
    const { result } = await renderLoaded();
    await fillForm(result);
    await act(async () => result.current.toggleTerms());
    await act(async () => result.current.toggleDataAuthorization());
    await act(async () => result.current.submit());
    expect(mockServices.current.registerAccount).toHaveBeenCalledWith({
      email: 'ana@ejemplo.test',
      termsAccepted: true,
      roleCode: 1,
      departmentCode: '76',
      municipalityCode: '76001',
    });
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/email-code',
      params: { email: 'ana@ejemplo.test', mode: 'register' },
    });
  });

  it.each([
    ['a network failure', createAppError('network', 'x'), 'EX-05'],
    ['a timeout', createAppError('timeout', 'x'), 'EX-21'],
    ['a server failure', createAppError('unknown', 'x', 500, 'ERROR_INTERNO'), 'EX-20'],
    ['a rejected API key', createAppError('unknown', 'x', 403, 'API_KEY_SIN_PERMISO'), 'EX-20'],
  ] as const)('shows %s of the catalogs without inventing data', async (_label, error, id) => {
    mockServices.current = fakeServices({
      catalog: catalog({ departments: jest.fn(async () => Promise.reject(error)) }),
    });
    const { result } = await renderHook(() => useRegistration());
    await waitFor(() => expect(result.current.catalogError).toBe(errorMessage(id)));
    expect(result.current.roles).toEqual([]);
    expect(result.current.departments).toEqual([]);
  });

  it('shows the municipalities error and loads them again on retry with the chosen department', async () => {
    const municipalities = jest
      .fn<Promise<typeof VALLE>, [string?]>()
      .mockRejectedValueOnce(createAppError('timeout', 'x'))
      .mockResolvedValue(VALLE);
    mockServices.current = fakeServices({ catalog: catalog({ municipalities }) });
    const { result } = await renderLoaded();
    await act(async () => result.current.selectDepartment('76'));
    await waitFor(() => expect(result.current.catalogError).toBe(errorMessage('EX-21')));
    expect(result.current.isLoadingMunicipalities).toBe(false);
    await act(async () => result.current.retryCatalogs());
    await waitFor(() => expect(result.current.municipalities).toEqual(VALLE));
    expect(municipalities).toHaveBeenLastCalledWith('76');
    expect(result.current.catalogError).toBeNull();
  });

  it('loads the catalogs again on retry', async () => {
    const departments = jest
      .fn<Promise<typeof DEPARTMENTS>, []>()
      .mockRejectedValueOnce(createAppError('network', 'x'))
      .mockResolvedValue(DEPARTMENTS);
    mockServices.current = fakeServices({ catalog: catalog({ departments }) });
    const { result } = await renderHook(() => useRegistration());
    await waitFor(() => expect(result.current.catalogError).not.toBeNull());
    await act(async () => result.current.retryCatalogs());
    await waitFor(() => expect(result.current.departments).toEqual(DEPARTMENTS));
    expect(result.current.catalogError).toBeNull();
  });

  it('shows EX-03 as text only when the email already exists', async () => {
    mockServices.current = fakeServices({
      catalog: catalog(),
      registerAccount: jest.fn(async () =>
        Promise.reject(createAppError('conflict', 'x', 409, 'USUARIO_YA_EXISTE')),
      ),
    });
    const { result } = await renderLoaded();
    await fillForm(result);
    await act(async () => result.current.toggleTerms());
    await act(async () => result.current.toggleDataAuthorization());
    await act(async () => result.current.submit());
    expect(result.current.formError).toBe(errorMessage('EX-03'));
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it.each([
    ['CATALOGO_INVALIDO', createAppError('invalid-input', 'x', 400, 'CATALOGO_INVALIDO'), 'N-11'],
    ['VALIDACION_FALLIDA', createAppError('invalid-input', 'x', 400, 'VALIDACION_FALLIDA'), 'N-11'],
    [
      'RATE_LIMIT_EXCEDIDO',
      createAppError('rate-limited', 'x', 429, 'RATE_LIMIT_EXCEDIDO'),
      'N-04',
    ],
    ['a network failure', createAppError('network', 'x'), 'EX-05'],
    ['a timeout', createAppError('timeout', 'x'), 'EX-21'],
    ['ERROR_INTERNO', createAppError('unknown', 'x', 500, 'ERROR_INTERNO'), 'EX-20'],
  ] as const)('shows the message of %s on submit', async (_label, error, id) => {
    mockServices.current = fakeServices({
      catalog: catalog(),
      registerAccount: jest.fn(async () => Promise.reject(error)),
    });
    const { result } = await renderLoaded();
    await fillForm(result);
    await act(async () => result.current.toggleTerms());
    await act(async () => result.current.toggleDataAuthorization());
    await act(async () => result.current.submit());
    expect(result.current.formError).toBe(errorMessage(id));
  });
});
