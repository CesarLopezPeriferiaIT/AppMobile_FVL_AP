/**
 * Render tests for the registration screen, its consents and its dialogs.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { createAppError } from '../../../../../src/core/errors/app-error';
import { errorMessage } from '../../../../../src/core/errors/error-catalog';
import type { AuthServices } from '../../../../../src/features/authentication/infrastructure/auth-services';
import { RegistrationScreen } from '../../../../../src/features/authentication/presentation/screens/registration-screen';
import { DATA_AUTHORIZATION_CONTENT } from '../../../../../src/features/authentication/presentation/data-authorization-content';
import { TERMS_CHECKBOX_LABEL } from '../../../../../src/features/authentication/presentation/terms-content';
import { fakeServices } from '../../../../support/fake-services';

const mockServices: { current: AuthServices } = { current: fakeServices() };
const mockRouter = { push: jest.fn(), back: jest.fn() };

jest.mock('../../../../../src/features/authentication/infrastructure/auth-services', () => ({
  getAuthServices: () => mockServices.current,
}));

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  get router() {
    return mockRouter;
  },
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.2.3' } },
}));

jest.setTimeout(20_000);

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

const catalog = (overrides: Partial<AuthServices['catalog']> = {}): AuthServices['catalog'] => ({
  roles: jest.fn(async () => [{ code: 1, name: 'Medico General' }]),
  departments: jest.fn(async () => [
    { code: '05', name: 'Antioquia' },
    { code: '76', name: 'Valle del Cauca' },
  ]),
  municipalities: jest.fn(async () => [{ code: '76001', name: 'Cali', departmentCode: '76' }]),
  ...overrides,
});

const renderScreen = async () => {
  await render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <RegistrationScreen />
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(isDisabled('Rol')).toBe(false));
};

const isDisabled = (label: string): boolean =>
  screen.getByLabelText(label).props.accessibilityState?.disabled === true;

const choose = async (field: string, option: string) => {
  await fireEvent.press(screen.getByLabelText(field));
  await fireEvent.press(await screen.findByLabelText(option));
};

const DATA_CHECKBOX_LABEL = DATA_AUTHORIZATION_CONTENT.checkboxLabel;

const acceptConsents = async () => {
  await fireEvent.press(screen.getByLabelText(TERMS_CHECKBOX_LABEL));
  await fireEvent.press(screen.getByLabelText(DATA_CHECKBOX_LABEL));
};

const fillForm = async () => {
  await fireEvent.changeText(screen.getByLabelText('Correo electrónico'), 'ana@ejemplo.test');
  await choose('Rol', 'Medico General');
  await choose('Departamento', 'Valle del Cauca');
  await waitFor(() => expect(isDisabled('Municipio')).toBe(false));
  await choose('Municipio', 'Cali');
};

beforeEach(() => {
  mockServices.current = fakeServices({ catalog: catalog() });
  Object.values(mockRouter).forEach((mock) => mock.mockClear());
});

describe('RegistrationScreen', () => {
  it('shows email, role, department, municipality and terms, without password', async () => {
    await renderScreen();
    expect(screen.getByLabelText('Correo electrónico').props.value).toBe('');
    [
      'Rol',
      'Departamento',
      'Municipio',
      TERMS_CHECKBOX_LABEL,
      DATA_CHECKBOX_LABEL,
      'Ver autorización',
      'Registrarme',
    ].forEach((label) => expect(screen.getByLabelText(label)).toBeTruthy());
    expect(screen.queryByLabelText(/contraseña/i)).toBeNull();
    expect(isDisabled('Municipio')).toBe(true);
  });

  it('shows no error before the first tap and keeps Registrarme enabled with an empty form', async () => {
    await renderScreen();
    expect(isDisabled('Registrarme')).toBe(false);
    [
      errorMessage('EX-02'),
      'Seleccione su rol.',
      'Seleccione su departamento.',
      'Seleccione su municipio.',
      errorMessage('EX-24'),
      errorMessage('N-25'),
    ].forEach((message) => expect(screen.queryByText(message)).toBeNull());
  });

  it('shows every missing field next to it on the first tap and sends nothing', async () => {
    await renderScreen();
    await fireEvent.press(screen.getByLabelText('Registrarme'));
    [
      'El correo no tiene un formato válido. Ejemplo: nombre@dominio.com',
      'Seleccione su rol.',
      'Seleccione su departamento.',
      'Seleccione su municipio.',
      'Para usar la aplicación debe aceptar los términos y condiciones.',
      'Para usar la aplicación debe autorizar el tratamiento de sus datos personales.',
    ].forEach((message) => expect(screen.getByText(message)).toBeTruthy());
    expect(mockServices.current.registerAccount).not.toHaveBeenCalled();
    expect(isDisabled('Registrarme')).toBe(false);
  });

  it.each([
    ['the terms', TERMS_CHECKBOX_LABEL, 'EX-24', 'N-25'],
    ['the data authorization', DATA_CHECKBOX_LABEL, 'N-25', 'EX-24'],
  ] as const)(
    'with only %s checked shows the other consent error and sends nothing',
    async (_label, checkbox, hiddenId, shownId) => {
      await renderScreen();
      await fillForm();
      await fireEvent.press(screen.getByLabelText(checkbox));
      await fireEvent.press(screen.getByLabelText('Registrarme'));
      expect(screen.getByText(errorMessage(shownId))).toBeTruthy();
      expect(screen.queryByText(errorMessage(hiddenId))).toBeNull();
      expect(mockServices.current.registerAccount).not.toHaveBeenCalled();
    },
  );

  it('clears each error when its field is corrected', async () => {
    await renderScreen();
    await fireEvent.press(screen.getByLabelText('Registrarme'));
    await fillForm();
    await acceptConsents();
    [
      errorMessage('EX-02'),
      'Seleccione su rol.',
      'Seleccione su departamento.',
      'Seleccione su municipio.',
      errorMessage('EX-24'),
      errorMessage('N-25'),
    ].forEach((message) => expect(screen.queryByText(message)).toBeNull());
  });

  it('keeps both checkboxes after opening and closing the data authorization', async () => {
    await renderScreen();
    await fillForm();
    await acceptConsents();
    await fireEvent.press(screen.getByLabelText('Ver autorización'));
    expect(screen.getByText('Autorización de tratamiento de datos personales')).toBeTruthy();
    expect(screen.getByText(/1\. Responsable del tratamiento/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Salir'));
    [TERMS_CHECKBOX_LABEL, DATA_CHECKBOX_LABEL].forEach((label) =>
      expect(screen.getByLabelText(label).props.accessibilityState).toMatchObject({
        checked: true,
      }),
    );
    expect(isDisabled('Registrarme')).toBe(false);
  });

  it('sends tyc true only after checking both and never with one', async () => {
    await renderScreen();
    await fillForm();
    await fireEvent.press(screen.getByLabelText(TERMS_CHECKBOX_LABEL));
    await fireEvent.press(screen.getByLabelText('Registrarme'));
    expect(mockServices.current.registerAccount).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText(DATA_CHECKBOX_LABEL));
    await fireEvent.press(screen.getByLabelText('Registrarme'));
    await waitFor(() =>
      expect(mockServices.current.registerAccount).toHaveBeenCalledWith(
        expect.objectContaining({ termsAccepted: true }),
      ),
    );
  });

  it('keeps the form and Registrarme enabled after opening and closing the terms', async () => {
    await renderScreen();
    await fillForm();
    await acceptConsents();
    await fireEvent(screen.getByLabelText('Correo electrónico'), 'focus');
    await fireEvent.press(screen.getByLabelText('Ver términos'));
    await fireEvent(screen.getByLabelText('Correo electrónico'), 'blur');
    await fireEvent.press(screen.getByLabelText('Salir'));
    expect(screen.getByLabelText('Correo electrónico').props.value).toBe('ana@ejemplo.test');
    ['Medico General', 'Valle del Cauca', 'Cali'].forEach((value) =>
      expect(screen.getByText(value)).toBeTruthy(),
    );
    expect(screen.getByLabelText(TERMS_CHECKBOX_LABEL).props.accessibilityState).toMatchObject({
      checked: true,
    });
    expect(isDisabled('Registrarme')).toBe(false);
  });

  it('keeps the checkbox unchecked after reading the terms without accepting them', async () => {
    await renderScreen();
    await fillForm();
    await fireEvent.press(screen.getByLabelText('Ver términos'));
    await fireEvent.press(screen.getByLabelText('Salir'));
    expect(screen.getByLabelText(TERMS_CHECKBOX_LABEL).props.accessibilityState).toMatchObject({
      checked: false,
    });
    expect(screen.queryByText(errorMessage('EX-24'))).toBeNull();
  });

  it.each([
    ['terms', 'Ver términos', 'Términos y condiciones', /1\. Objeto y alcance/],
    [
      'data authorization',
      'Ver autorización',
      'Autorización de tratamiento de datos personales',
      /1\. Responsable del tratamiento/,
    ],
  ] as const)(
    'opens the %s dialog with title, text, Salir and Continuar',
    async (_l, link, title, text) => {
      await renderScreen();
      await fireEvent.press(screen.getByLabelText(link));
      expect(screen.getByText(title)).toBeTruthy();
      expect(screen.getByText(text)).toBeTruthy();
      expect(screen.getByLabelText('Salir')).toBeTruthy();
      expect(screen.getByLabelText('Continuar')).toBeTruthy();
      expect(screen.queryByText('Cerrar')).toBeNull();
    },
  );

  it.each([
    ['terms', 'Ver términos', TERMS_CHECKBOX_LABEL, DATA_CHECKBOX_LABEL],
    ['data authorization', 'Ver autorización', DATA_CHECKBOX_LABEL, TERMS_CHECKBOX_LABEL],
  ])(
    'marks only the %s checkbox with Continuar and closes the dialog',
    async (_label, link, checkbox, other) => {
      await renderScreen();
      await fireEvent.press(screen.getByLabelText(link));
      await fireEvent.press(screen.getByLabelText('Continuar'));
      expect(screen.queryByLabelText('Continuar')).toBeNull();
      expect(screen.getByLabelText(checkbox).props.accessibilityState).toMatchObject({
        checked: true,
      });
      expect(screen.getByLabelText(other).props.accessibilityState).toMatchObject({
        checked: false,
      });
      await fireEvent.press(screen.getByLabelText(link));
      await fireEvent.press(screen.getByLabelText('Continuar'));
      expect(screen.getByLabelText(checkbox).props.accessibilityState).toMatchObject({
        checked: true,
      });
    },
  );

  it.each([
    ['Salir', 'Salir'],
    ['a tap outside', 'Cerrar sin aceptar'],
  ])('closes with %s without marking nor unmarking', async (_label, action) => {
    await renderScreen();
    await fireEvent.press(screen.getByLabelText('Ver términos'));
    await fireEvent.press(screen.getByLabelText(action, { includeHiddenElements: true }));
    expect(screen.queryByLabelText('Continuar')).toBeNull();
    expect(screen.getByLabelText(TERMS_CHECKBOX_LABEL).props.accessibilityState).toMatchObject({
      checked: false,
    });
    await fireEvent.press(screen.getByLabelText(TERMS_CHECKBOX_LABEL));
    await fireEvent.press(screen.getByLabelText('Ver términos'));
    await fireEvent.press(screen.getByLabelText(action, { includeHiddenElements: true }));
    expect(screen.getByLabelText(TERMS_CHECKBOX_LABEL).props.accessibilityState).toMatchObject({
      checked: true,
    });
  });

  it('clears the EX-24 error when the terms are accepted with Continuar', async () => {
    await renderScreen();
    await fireEvent.press(screen.getByLabelText('Registrarme'));
    expect(screen.getByText(errorMessage('EX-24'))).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Ver términos'));
    await fireEvent.press(screen.getByLabelText('Continuar'));
    expect(screen.queryByText(errorMessage('EX-24'))).toBeNull();
  });

  it('moves the scroll indicator of the dialog while the text scrolls', async () => {
    await renderScreen();
    await fireEvent.press(screen.getByLabelText('Ver términos'));
    expect(screen.queryByTestId('consent-scroll-thumb')).toBeNull();
    await fireEvent(screen.getByTestId('consent-body'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 300 } },
    });
    await fireEvent(screen.getByTestId('consent-scroll'), 'contentSizeChange', 300, 900);
    expect(screen.getByTestId('consent-scroll-thumb')).toHaveStyle({ top: 0, height: 100 });
    await fireEvent.scroll(screen.getByTestId('consent-scroll'), {
      nativeEvent: { contentOffset: { x: 0, y: 600 } },
    });
    expect(screen.getByTestId('consent-scroll-thumb')).toHaveStyle({ top: 200 });
  });

  it('marks the chosen option when the selector opens again and closes with Cerrar', async () => {
    await renderScreen();
    await choose('Rol', 'Medico General');
    await fireEvent.press(screen.getByLabelText('Rol'));
    expect(screen.getByLabelText('Medico General').props.accessibilityState).toMatchObject({
      selected: true,
    });
    await fireEvent.press(screen.getByLabelText('Cerrar Rol'));
    expect(screen.queryByLabelText('Cerrar Rol')).toBeNull();
    expect(screen.getByText('Medico General')).toBeTruthy();
  });

  it('registers and opens the code screen', async () => {
    await renderScreen();
    await fillForm();
    await acceptConsents();
    await fireEvent.press(screen.getByLabelText('Registrarme'));
    await waitFor(() =>
      expect(mockServices.current.registerAccount).toHaveBeenCalledWith({
        email: 'ana@ejemplo.test',
        termsAccepted: true,
        roleCode: 1,
        departmentCode: '76',
        municipalityCode: '76001',
      }),
    );
    expect(mockServices.current.catalog.municipalities).toHaveBeenCalledWith('76');
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/email-code',
      params: { email: 'ana@ejemplo.test', mode: 'register' },
    });
  });

  it('shows EX-03 as text, without an action, when the email exists', async () => {
    mockServices.current = fakeServices({
      catalog: catalog(),
      registerAccount: jest.fn(async () =>
        Promise.reject(createAppError('conflict', 'x', 409, 'USUARIO_YA_EXISTE')),
      ),
    });
    await renderScreen();
    await fillForm();
    await acceptConsents();
    await fireEvent.press(screen.getByLabelText('Registrarme'));
    expect(await screen.findByText(errorMessage('EX-03'))).toBeTruthy();
    expect(screen.queryByText('Ingresar con correo')).toBeNull();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('shows the generic N-11 for CATALOGO_INVALIDO without technical details', async () => {
    mockServices.current = fakeServices({
      catalog: catalog(),
      registerAccount: jest.fn(async () =>
        Promise.reject(
          createAppError('invalid-input', 'detalle técnico', 400, 'CATALOGO_INVALIDO'),
        ),
      ),
    });
    await renderScreen();
    await fillForm();
    await acceptConsents();
    await fireEvent.press(screen.getByLabelText('Registrarme'));
    expect(await screen.findByText(errorMessage('N-11'))).toBeTruthy();
    expect(screen.queryByText(/detalle técnico/)).toBeNull();
    expect(screen.queryByLabelText('Ingresar con correo')).toBeNull();
  });

  it('shows EX-05 when the catalogs fail and loads them again on Reintentar', async () => {
    const roles = jest
      .fn<Promise<{ code: number; name: string }[]>, []>()
      .mockRejectedValueOnce(createAppError('network', 'x'))
      .mockResolvedValue([{ code: 1, name: 'Medico General' }]);
    mockServices.current = fakeServices({ catalog: catalog({ roles }) });
    await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <RegistrationScreen />
      </SafeAreaProvider>,
    );
    expect(await screen.findByText(errorMessage('EX-05'))).toBeTruthy();
    expect(isDisabled('Rol')).toBe(true);
    await fireEvent.press(screen.getByLabelText('Reintentar'));
    await waitFor(() => expect(isDisabled('Rol')).toBe(false));
    expect(screen.queryByText(errorMessage('EX-05'))).toBeNull();
  });
});
