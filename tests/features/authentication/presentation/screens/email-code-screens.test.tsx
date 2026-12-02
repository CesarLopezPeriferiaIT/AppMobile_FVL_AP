/**
 * Render tests for the email sign in and email code screens.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { createAppError } from '../../../../../src/core/errors/app-error';
import { errorMessage } from '../../../../../src/core/errors/error-catalog';
import type { AuthServices } from '../../../../../src/features/authentication/infrastructure/auth-services';
import { useAuthStore } from '../../../../../src/features/authentication/presentation/auth-store';
import { EmailCodeScreen } from '../../../../../src/features/authentication/presentation/screens/email-code-screen';
import { EmailSignInScreen } from '../../../../../src/features/authentication/presentation/screens/email-sign-in-screen';
import { fakeServices } from '../../../../support/fake-services';
import { USER } from '../../../../support/fakes';

const mockServices: { current: AuthServices } = { current: fakeServices() };
const mockRouter = { push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() };
const mockParams: { current: Record<string, string> } = { current: {} };
const mockCaptcha = jest.fn(async (_action: string): Promise<void> => undefined);

jest.mock('../../../../../src/features/authentication/infrastructure/auth-services', () => ({
  getAuthServices: () => mockServices.current,
}));

jest.mock('../../../../../src/features/authentication/presentation/email-sign-in-config', () => ({
  ...jest.requireActual<object>(
    '../../../../../src/features/authentication/presentation/email-sign-in-config',
  ),
  CAPTCHA_CHALLENGE: (action: string) => mockCaptcha(action),
}));

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  get router() {
    return mockRouter;
  },
  useLocalSearchParams: () => mockParams.current,
  Redirect: ({ href }: { href: string }) => {
    const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
    return <Text>{`redirect:${href}`}</Text>;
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

const renderScreen = (element: ReactElement) =>
  render(<SafeAreaProvider initialMetrics={METRICS}>{element}</SafeAreaProvider>);

const isDisabled = (label: string): boolean =>
  screen.getByLabelText(label).props.accessibilityState?.disabled === true;

beforeEach(() => {
  mockServices.current = fakeServices();
  mockParams.current = {};
  mockCaptcha.mockClear();
  mockCaptcha.mockImplementation(async () => undefined);
  Object.values(mockRouter).forEach((mock) => mock.mockClear());
  useAuthStore.setState({
    status: 'unauthenticated',
    user: null,
    login: { reason: null },
  });
});

describe('EmailSignInScreen', () => {
  it('keeps the button disabled until the email has arroba and domain', async () => {
    await renderScreen(<EmailSignInScreen />);
    expect(isDisabled('Enviar código')).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('Correo electrónico'), 'ana@ejemplo');
    expect(isDisabled('Enviar código')).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('Correo electrónico'), 'ana@ejemplo.test');
    expect(isDisabled('Enviar código')).toBe(false);
  });

  it('passes the captcha, requests the code and opens the code screen', async () => {
    await renderScreen(<EmailSignInScreen />);
    await fireEvent.changeText(screen.getByLabelText('Correo electrónico'), ' Ana@Ejemplo.TEST ');
    await fireEvent.press(screen.getByLabelText('Enviar código'));
    await waitFor(() =>
      expect(mockRouter.push).toHaveBeenCalledWith({
        pathname: '/email-code',
        params: { email: 'ana@ejemplo.test' },
      }),
    );
    expect(mockCaptcha).toHaveBeenCalledWith('request-code');
    expect(mockServices.current.startEmailSignIn).toHaveBeenCalledWith('ana@ejemplo.test');
  });

  it('does not request the code when the captcha fails', async () => {
    mockCaptcha.mockImplementation(async () => Promise.reject(new Error('captcha')));
    await renderScreen(<EmailSignInScreen />);
    await fireEvent.changeText(screen.getByLabelText('Correo electrónico'), 'ana@ejemplo.test');
    await fireEvent.press(screen.getByLabelText('Enviar código'));
    expect(
      await screen.findByText('No fue posible enviar el código. Intente de nuevo.'),
    ).toBeTruthy();
    expect(mockServices.current.startEmailSignIn).not.toHaveBeenCalled();
  });

  it('shows only the logo, the version, the email field and the button', async () => {
    await renderScreen(<EmailSignInScreen />);
    expect(screen.getByText('Versión 1.2.3 (Beta)')).toBeTruthy();
    expect(screen.getByLabelText('Correo electrónico')).toBeTruthy();
    expect(screen.getByLabelText('Enviar código')).toBeTruthy();
    expect(screen.queryByText(/Escribe tu correo/)).toBeNull();
    expect(screen.queryByLabelText('Datos de registro (opcional)')).toBeNull();
    expect(screen.queryByLabelText('Rol')).toBeNull();
    expect(screen.queryByLabelText('Departamento')).toBeNull();
    expect(screen.queryByLabelText('Municipio')).toBeNull();
  });

  it.each([
    ['offline-expired', 'Su sesión venció. Ingrese con su correo para continuar.'],
    ['pin-expired', 'Su PIN venció. Ingrese con su correo y cree un PIN nuevo.'],
  ] as const)('shows the %s reason with the email always empty', async (reason, message) => {
    useAuthStore.setState({ user: USER, login: { reason } });
    await renderScreen(<EmailSignInScreen />);
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.getByLabelText('Correo electrónico').props.value).toBe('');
    expect(isDisabled('Enviar código')).toBe(true);
  });

  it('starts empty on the standard sign in', async () => {
    useAuthStore.setState({ user: USER });
    await renderScreen(<EmailSignInScreen />);
    expect(screen.getByLabelText('Correo electrónico').props.value).toBe('');
  });

  it('returns to the PIN when it came from "Usar correo"', async () => {
    useAuthStore.setState({
      status: 'unauthenticated',
      user: USER,
      login: { reason: null, fromPin: true },
    });
    await renderScreen(<EmailSignInScreen />);
    expect(screen.getByLabelText('Correo electrónico').props.value).toBe('');
    await fireEvent.press(screen.getByLabelText('Volver al PIN'));
    expect(useAuthStore.getState().status).toBe('locked');
  });

  it.each([
    ['the standard sign in', { reason: null }],
    ['a blocked PIN', { reason: 'pin-blocked' as const }],
  ])('offers no way back to the PIN from %s', async (_label, login) => {
    useAuthStore.setState({ user: USER, login });
    await renderScreen(<EmailSignInScreen />);
    expect(screen.queryByLabelText('Volver al PIN')).toBeNull();
  });

  it('shows the resend limit from the central map', async () => {
    mockServices.current = fakeServices({
      startEmailSignIn: jest.fn(async () =>
        Promise.reject(createAppError('rate-limited', 'x', 429, 'RATE_LIMIT_EXCEDIDO')),
      ),
    });
    await renderScreen(<EmailSignInScreen />);
    await fireEvent.changeText(screen.getByLabelText('Correo electrónico'), 'ana@ejemplo.test');
    await fireEvent.press(screen.getByLabelText('Enviar código'));
    expect(
      await screen.findByText('Espere unos momentos antes de solicitar otro código.'),
    ).toBeTruthy();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });
});

describe('EmailSignInScreen with login errors while requesting the code', () => {
  it.each([
    [
      'CREDENCIALES_INVALIDAS',
      createAppError('unauthorized', 'x', 401, 'CREDENCIALES_INVALIDAS'),
      'EX-17',
    ],
    [
      'CUENTA_POR_CONFIRMAR',
      createAppError('account-pending', 'x', 403, 'CUENTA_POR_CONFIRMAR'),
      'EX-17',
    ],
    [
      'USUARIO_NO_ENCONTRADO',
      createAppError('unknown', 'x', 404, 'USUARIO_NO_ENCONTRADO'),
      'EX-17',
    ],
    [
      'CUENTA_DESACTIVADA',
      createAppError('account-disabled', 'x', 403, 'CUENTA_DESACTIVADA'),
      'N-20',
    ],
    [
      'RATE_LIMIT_EXCEDIDO',
      createAppError('rate-limited', 'x', 429, 'RATE_LIMIT_EXCEDIDO'),
      'N-04',
    ],
    ['a network failure', createAppError('network', 'x'), 'EX-19'],
    ['a timeout', createAppError('timeout', 'x'), 'EX-21'],
    ['ERROR_INTERNO', createAppError('unknown', 'x', 500, 'ERROR_INTERNO'), 'EX-20'],
  ] as const)('shows %s on the email screen and stays there', async (_label, error, id) => {
    mockServices.current = fakeServices({
      startEmailSignIn: jest.fn(async () => Promise.reject(error)),
    });
    await renderScreen(<EmailSignInScreen />);
    await fireEvent.changeText(screen.getByLabelText('Correo electrónico'), 'ana@ejemplo.test');
    await fireEvent.press(screen.getByLabelText('Enviar código'));
    expect(await screen.findByText(errorMessage(id))).toBeTruthy();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });
});

describe('EmailSignInScreen email validation', () => {
  it('asks for the email when submitting from the keyboard without one', async () => {
    await renderScreen(<EmailSignInScreen />);
    await fireEvent(screen.getByLabelText('Correo electrónico'), 'submitEditing');
    expect(await screen.findByText(errorMessage('N-06'))).toBeTruthy();
    expect(mockServices.current.startEmailSignIn).not.toHaveBeenCalled();
  });

  it('shows EX-02 and normalizes the email when leaving the field with an invalid one', async () => {
    await renderScreen(<EmailSignInScreen />);
    await fireEvent.changeText(screen.getByLabelText('Correo electrónico'), ' Ana@Ejemplo ');
    await fireEvent(screen.getByLabelText('Correo electrónico'), 'blur');
    expect(await screen.findByText(errorMessage('EX-02'))).toBeTruthy();
    expect(screen.getByLabelText('Correo electrónico').props.value).toBe('ana@ejemplo');
  });
});

describe('EmailSignInScreen registered email check', () => {
  it('shows EX-17 and stays on the email screen when the email is not registered', async () => {
    mockServices.current = fakeServices({
      startEmailSignIn: jest.fn(async () =>
        Promise.reject(createAppError('unauthorized', 'x', 401, 'CODIGO_ACCESO_NO_EXISTE')),
      ),
    });
    await renderScreen(<EmailSignInScreen />);
    await fireEvent.changeText(screen.getByLabelText('Correo electrónico'), 'nadie@ejemplo.test');
    await fireEvent.press(screen.getByLabelText('Enviar código'));
    expect(await screen.findByText('Usuario no registrado.')).toBeTruthy();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it('goes to the PIN when the check signs in by chance', async () => {
    mockServices.current = fakeServices({
      startEmailSignIn: jest.fn(async () => ({ kind: 'signed-in' as const, user: USER })),
    });
    await renderScreen(<EmailSignInScreen />);
    await fireEvent.changeText(screen.getByLabelText('Correo electrónico'), 'ana@ejemplo.test');
    await fireEvent.press(screen.getByLabelText('Enviar código'));
    await waitFor(() => expect(useAuthStore.getState().status).toBe('pin-setup'));
    expect(mockRouter.push).not.toHaveBeenCalled();
  });
});

describe('EmailSignInScreen without terms', () => {
  it('shows no terms checkbox, link or message', async () => {
    await renderScreen(<EmailSignInScreen />);
    expect(screen.queryByLabelText('He leído y acepto los términos y condiciones')).toBeNull();
    expect(screen.queryByLabelText('Ver términos')).toBeNull();
    expect(screen.queryByText(/términos y condiciones/)).toBeNull();
  });

  it('requests the code and opens the code screen without accepting terms', async () => {
    await renderScreen(<EmailSignInScreen />);
    await fireEvent.changeText(screen.getByLabelText('Correo electrónico'), 'ana@ejemplo.test');
    expect(isDisabled('Enviar código')).toBe(false);
    await fireEvent.press(screen.getByLabelText('Enviar código'));
    await waitFor(() =>
      expect(mockRouter.push).toHaveBeenCalledWith({
        pathname: '/email-code',
        params: { email: 'ana@ejemplo.test' },
      }),
    );
    expect(mockServices.current.startEmailSignIn).toHaveBeenCalledWith('ana@ejemplo.test');
  });

  it('signs in from the code screen without a terms version', async () => {
    mockParams.current = { email: 'ana@ejemplo.test' };
    await renderScreen(<EmailCodeScreen />);
    await fireEvent.changeText(screen.getByLabelText('Código'), '123456');
    await fireEvent.press(screen.getByLabelText('Ingresar'));
    await waitFor(() =>
      expect(mockServices.current.signInWithEmailCode).toHaveBeenCalledWith({
        email: 'ana@ejemplo.test',
        code: '123456',
      }),
    );
  });
});

describe('EmailSignInScreen after a closed session', () => {
  it('shows N-05 when the server declared the session invalid', async () => {
    useAuthStore.setState({ login: { reason: 'session-invalid' } });
    await renderScreen(<EmailSignInScreen />);
    expect(screen.getByText(errorMessage('N-05'))).toBeTruthy();
  });
});

describe('EmailSignInScreen registration', () => {
  it('opens the registration screen with Registrarme', async () => {
    await renderScreen(<EmailSignInScreen />);
    await fireEvent.press(screen.getByLabelText('Registrarme'));
    expect(mockRouter.push).toHaveBeenCalledWith('/register');
  });

  it('shows N-18 when it comes back from a confirmed registration', async () => {
    mockParams.current = { confirmed: '1' };
    await renderScreen(<EmailSignInScreen />);
    expect(screen.getByText(errorMessage('N-18'))).toBeTruthy();
  });
});

describe('EmailCodeScreen in register mode', () => {
  beforeEach(() => {
    mockParams.current = { email: 'ana@ejemplo.test', mode: 'register' };
  });

  it('shows EX-07 after the registration and keeps it while typing the code', async () => {
    await renderScreen(<EmailCodeScreen />);
    expect(screen.getByText('Se envió correo para confirmación de correo')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Código'), '123');
    expect(screen.getByText(errorMessage('EX-07'))).toBeTruthy();
  });

  it.each([
    ['register', 'EX-05', 'Confirmar', 'confirmEmail'],
    ['sign-in', 'EX-19', 'Ingresar', 'signInWithEmailCode'],
  ] as const)('shows the offline message of the %s mode', async (mode, id, button, service) => {
    mockParams.current = { email: 'ana@ejemplo.test', mode };
    mockServices.current = fakeServices({
      [service]: jest.fn(async () => Promise.reject(createAppError('network', 'x'))),
    });
    await renderScreen(<EmailCodeScreen />);
    await fireEvent.changeText(screen.getByLabelText('Código'), '123456');
    await fireEvent.press(screen.getByLabelText(button));
    expect(await screen.findByText(errorMessage(id))).toBeTruthy();
  });

  it('shows no EX-07 in the sign in mode', async () => {
    mockParams.current = { email: 'ana@ejemplo.test' };
    await renderScreen(<EmailCodeScreen />);
    expect(screen.queryByText(errorMessage('EX-07'))).toBeNull();
  });

  it('confirms the email, never signs in and returns to the email screen', async () => {
    await renderScreen(<EmailCodeScreen />);
    expect(screen.queryByLabelText('Reenviar código')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Código'), '123456');
    await fireEvent.press(screen.getByLabelText('Confirmar'));
    await waitFor(() =>
      expect(mockServices.current.confirmEmail).toHaveBeenCalledWith('ana@ejemplo.test', '123456'),
    );
    expect(mockServices.current.signInWithEmailCode).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(mockRouter.dismissTo).toHaveBeenCalledWith({
        pathname: '/email-sign-in',
        params: { confirmed: '1' },
      }),
    );
    expect(useAuthStore.getState().status).toBe('unauthenticated');
  });

  it.each([
    ['CODIGO_CONFIRMACION_INVALIDO', 'unauthorized', 'N-01'],
    ['CODIGO_CONFIRMACION_VENCIDO', 'unauthorized', 'N-02'],
    ['CODIGO_CONFIRMACION_INVALIDADO', 'rate-limited', 'N-03'],
  ] as const)('shows %s with its catalog message', async (serverCode, code, id) => {
    mockServices.current = fakeServices({
      confirmEmail: jest.fn(async () => Promise.reject(createAppError(code, 'x', 400, serverCode))),
    });
    await renderScreen(<EmailCodeScreen />);
    await fireEvent.changeText(screen.getByLabelText('Código'), '123456');
    await fireEvent.press(screen.getByLabelText('Confirmar'));
    expect(await screen.findByText(errorMessage(id))).toBeTruthy();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });
});

describe('EmailCodeScreen', () => {
  it.each<Record<string, string>>([{}, { email: 'no-es-correo' }])(
    'goes back to the email screen without a valid email',
    async (params) => {
      mockParams.current = params;
      await renderScreen(<EmailCodeScreen />);
      expect(screen.getByText('redirect:/email-sign-in')).toBeTruthy();
    },
  );

  it('shows N-04, not N-03, when resending the code hits the limit of /auth/login', async () => {
    jest.useFakeTimers();
    try {
      mockParams.current = { email: 'ana@ejemplo.test' };
      mockServices.current = fakeServices({
        requestEmailCode: jest.fn(async () =>
          Promise.reject(createAppError('rate-limited', 'x', 429, 'RATE_LIMIT_EXCEDIDO')),
        ),
      });
      await renderScreen(<EmailCodeScreen />);
      await act(async () => jest.advanceTimersByTime(60_000));
      await fireEvent.press(screen.getByLabelText('Reenviar código'));
      expect(await screen.findByText(errorMessage('N-04'))).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('takes length and type of the code from the configuration', async () => {
    mockParams.current = { email: 'ana@ejemplo.test' };
    await renderScreen(<EmailCodeScreen />);
    const field = screen.getByLabelText('Código');
    expect(field.props.maxLength).toBe(6);
    expect(field.props.keyboardType).toBe('number-pad');
    expect(
      screen.getByText('Escribe el código de 6 caracteres que enviamos a ana@ejemplo.test.'),
    ).toBeTruthy();
  });

  it('enables Ingresar only with a complete code and drops what does not fit', async () => {
    mockParams.current = { email: 'ana@ejemplo.test' };
    await renderScreen(<EmailCodeScreen />);
    await fireEvent.changeText(screen.getByLabelText('Código'), '12345');
    expect(isDisabled('Ingresar')).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('Código'), '12 34 56 78');
    expect(screen.getByLabelText('Código').props.value).toBe('123456');
    expect(isDisabled('Ingresar')).toBe(false);
  });

  it('signs in with the code, then asks for the PIN', async () => {
    mockParams.current = { email: 'ana@ejemplo.test' };
    await renderScreen(<EmailCodeScreen />);
    await fireEvent.changeText(screen.getByLabelText('Código'), '123456');
    await fireEvent.press(screen.getByLabelText('Ingresar'));
    await waitFor(() => expect(useAuthStore.getState().status).toBe('pin-setup'));
    expect(mockCaptcha).toHaveBeenCalledWith('verify-code');
    expect(mockServices.current.signInWithEmailCode).toHaveBeenCalledWith({
      email: 'ana@ejemplo.test',
      code: '123456',
    });
    expect(useAuthStore.getState().user).toEqual(USER);
  });

  it.each([
    ['CODIGO_ACCESO_INVALIDO', 'unauthorized', 'El código no es correcto. Intente de nuevo.'],
    ['CODIGO_ACCESO_VENCIDO', 'unauthorized', 'El código venció. Solicite uno nuevo.'],
    [
      'CODIGO_ACCESO_INVALIDADO',
      'rate-limited',
      'Superó el número de intentos. Solicite un código nuevo.',
    ],
    ['VALIDACION_FALLIDA', 'invalid-input', 'Revise los datos e intente de nuevo.'],
    ['CODIGO_ACCESO_NO_EXISTE', 'unauthorized', 'Usuario no registrado.'],
    ['CUENTA_POR_CONFIRMAR', 'account-pending', 'Usuario no registrado.'],
    [
      'CUENTA_DESACTIVADA',
      'account-disabled',
      'Su cuenta está desactivada. Comuníquese con soporte.',
    ],
    [
      'RATE_LIMIT_EXCEDIDO',
      'rate-limited',
      'Superó el número de intentos. Solicite un código nuevo.',
    ],
  ] as const)(
    'shows %s from the central map and clears the code',
    async (serverCode, code, message) => {
      mockServices.current = fakeServices({
        signInWithEmailCode: jest.fn(async () =>
          Promise.reject(createAppError(code, 'x', 400, serverCode)),
        ),
      });
      mockParams.current = { email: 'ana@ejemplo.test' };
      await renderScreen(<EmailCodeScreen />);
      await fireEvent.changeText(screen.getByLabelText('Código'), '000000');
      await fireEvent.press(screen.getByLabelText('Ingresar'));
      expect(await screen.findByText(message)).toBeTruthy();
      expect(screen.getByLabelText('Código').props.value).toBe('');
      expect(useAuthStore.getState().status).toBe('unauthenticated');
    },
  );

  it.each([null, 'offline-expired', 'pin-blocked'] as const)(
    'after the code with the %s reason, always asks for a new PIN',
    async (reason) => {
      mockServices.current = fakeServices({
        signInWithEmailCode: jest.fn(async () => ({
          kind: 'signed-in' as const,
          user: USER,
        })),
      });
      useAuthStore.setState({ user: USER, login: { reason } });
      mockParams.current = { email: USER.email };
      await renderScreen(<EmailCodeScreen />);
      await fireEvent.changeText(screen.getByLabelText('Código'), '123456');
      await fireEvent.press(screen.getByLabelText('Ingresar'));
      await waitFor(() => expect(useAuthStore.getState().status).toBe('pin-setup'));
    },
  );

  it('offers no "Cambiar de usuario" anymore', async () => {
    mockParams.current = { email: USER.email };
    await renderScreen(<EmailCodeScreen />);
    expect(screen.queryByLabelText('Cambiar de usuario')).toBeNull();
  });

  it('goes back to change the email', async () => {
    mockParams.current = { email: 'ana@ejemplo.test' };
    await renderScreen(<EmailCodeScreen />);
    await fireEvent.press(screen.getByLabelText('Cambiar correo'));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  describe('resend countdown', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('counts down the configured wait and then resends a new code', async () => {
      mockParams.current = { email: 'ana@ejemplo.test' };
      await renderScreen(<EmailCodeScreen />);
      expect(screen.getByText('Reenviar código en 1:00')).toBeTruthy();
      expect(isDisabled('Reenviar código')).toBe(true);
      await act(async () => {
        jest.advanceTimersByTime(15_000);
      });
      expect(screen.getByText('Reenviar código en 0:45')).toBeTruthy();
      await act(async () => {
        jest.advanceTimersByTime(45_000);
      });
      expect(screen.getByText('Reenviar código')).toBeTruthy();
      expect(isDisabled('Reenviar código')).toBe(false);
      await fireEvent.press(screen.getByLabelText('Reenviar código'));
      expect(await screen.findByText(errorMessage('N-21'))).toBeTruthy();
      expect(screen.queryByText(errorMessage('EX-07'))).toBeNull();
      expect(mockServices.current.requestEmailCode).toHaveBeenCalledWith('ana@ejemplo.test');
      expect(mockServices.current.startEmailSignIn).not.toHaveBeenCalled();
      expect(mockCaptcha).toHaveBeenCalledWith('request-code');
      expect(screen.getByText('Reenviar código en 1:00')).toBeTruthy();
    });
  });
});
