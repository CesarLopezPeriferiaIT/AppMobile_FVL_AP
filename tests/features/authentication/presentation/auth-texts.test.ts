/**
 * Tests that keep the wording of the authentication screen titles and labels.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { AUTH_TEXTS } from '../../../../src/features/authentication/presentation/auth-texts';

describe('AUTH_TEXTS', () => {
  it.each([
    ['emailLabel', 'Correo electrónico'],
    ['sendCode', 'Enviar código'],
    ['register', 'Registrarme'],
    ['codeTitle', 'Revisa tu correo'],
    ['createPin', 'Crea tu PIN'],
    ['confirmPin', 'Confirma tu PIN'],
    ['enterPin', 'Introduce tu PIN'],
    ['exitDialog', 'Salir'],
    ['continueDialog', 'Continuar'],
  ] as const)('keeps the wording of %s', (key, text) => {
    expect(AUTH_TEXTS[key]).toBe(text);
  });

  it('builds the texts with values', () => {
    expect(AUTH_TEXTS.codeHint(6, 'ana@ejemplo.test')).toBe(
      'Escribe el código de 6 caracteres que enviamos a ana@ejemplo.test.',
    );
    expect(AUTH_TEXTS.resendCodeIn('0:45')).toBe('Reenviar código en 0:45');
    expect(AUTH_TEXTS.closeNamed('Rol')).toBe('Cerrar Rol');
    expect(AUTH_TEXTS.digitKey('7')).toBe('Dígito 7');
  });
});
