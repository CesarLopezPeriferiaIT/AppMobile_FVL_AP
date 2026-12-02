/**
 * Tests for the message catalog: IDs and texts approved, adapted and pending.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { ERROR_MESSAGE_IDS, errorMessage } from '../../../src/core/errors/error-catalog';

describe('error catalog', () => {
  it('has the ids of the approved Excel plus the new ones, with EX-05 and EX-19 apart', () => {
    expect(ERROR_MESSAGE_IDS.sort()).toEqual(
      [
        'EX-02',
        'EX-03',
        'EX-05',
        'EX-07',
        'EX-11',
        'EX-12',
        'EX-13',
        'EX-14',
        'EX-15',
        'EX-17',
        'EX-18',
        'EX-19',
        'EX-20',
        'EX-21',
        'EX-24',
        'N-01',
        'N-02',
        'N-03',
        'N-04',
        'N-05',
        'N-06',
        'N-07',
        'N-08',
        'N-09',
        'N-10',
        'N-11',
        'N-12',
        'N-13',
        'N-14',
        'N-15',
        'N-16',
        'N-18',
        'N-20',
        'N-21',
        'N-22',
        'N-23',
        'N-24',
        'N-25',
      ].sort(),
    );
    expect(errorMessage('EX-19')).not.toBe(errorMessage('EX-05'));
  });

  it.each([
    ['EX-02', 'El correo no tiene un formato válido. Ejemplo: nombre@dominio.com'],
    ['EX-05', 'No hay conexión a internet. Para registrarse necesita conexión.'],
    ['EX-12', 'El PIN es muy simple (por ejemplo 1111 o 1234). Elija otro.'],
    ['EX-17', 'Usuario no registrado.'],
    ['EX-18', 'No se pudo verificar que usted no es un robot. Intente de nuevo.'],
    ['EX-19', 'No hay conexión a internet.'],
    ['EX-21', 'Tiempo de espera agotado. Verifique su conexión e intente de nuevo.'],
    ['EX-24', 'Para usar la aplicación debe aceptar los términos y condiciones.'],
  ] as const)('keeps the exact text of the approved Excel for %s', (id, text) => {
    expect(errorMessage(id)).toBe(text);
  });

  it.each([
    ['EX-03', 'Este usuario ya existe.'],
    ['EX-11', 'Los PIN no coinciden. Intente de nuevo.'],
    ['EX-07', 'Se envió correo para confirmación de correo'],
    ['EX-14', 'PIN bloqueado. Ingrese con su correo y cree un PIN nuevo.'],
    ['EX-15', 'Su PIN venció. Ingrese con su correo y cree un PIN nuevo.'],
  ] as const)('keeps the text adapted from the Excel for %s', (id, text) => {
    expect(errorMessage(id)).toBe(text);
  });

  it.each([
    ['N-01', 'El código no es correcto. Intente de nuevo.'],
    ['N-02', 'El código venció. Solicite uno nuevo.'],
    ['N-03', 'Superó el número de intentos. Solicite un código nuevo.'],
    ['N-04', 'Espere unos momentos antes de solicitar otro código.'],
    ['N-05', 'Su sesión venció. Ingrese con su correo para continuar.'],
    ['N-06', 'Ingrese su correo electrónico.'],
    ['N-07', 'No fue posible acceder al almacenamiento seguro del dispositivo. Intente de nuevo.'],
    ['N-08', 'El PIN debe tener 4 dígitos.'],
    [
      'N-09',
      'No fue posible cerrar la sesión en este dispositivo. Su sesión sigue abierta; intente de nuevo.',
    ],
    ['N-10', 'Ocurrió un error inesperado. Intente de nuevo.'],
    ['N-11', 'Revise los datos e intente de nuevo.'],
    ['N-12', 'No fue posible enviar el código. Intente de nuevo.'],
    ['N-13', 'No fue posible validar el código. Intente de nuevo.'],
    ['N-14', 'No fue posible reenviar el código. Intente de nuevo.'],
    ['N-15', 'No fue posible abrir el ingreso con correo. Intente de nuevo.'],
    [
      'N-16',
      'La aplicación no puede iniciar porque falta una variable de configuración o su valor no es válido.',
    ],
    ['N-18', 'Su correo quedó confirmado.'],
    ['N-21', 'Le enviamos un código al correo ingresado.'],
    ['N-22', 'Seleccione su rol.'],
    ['N-23', 'Seleccione su departamento.'],
    ['N-24', 'Seleccione su municipio.'],
    ['N-25', 'Para usar la aplicación debe autorizar el tratamiento de sus datos personales.'],
  ] as const)('keeps the usted text of %s', (id, text) => {
    expect(errorMessage(id)).toBe(text);
  });

  it('fills the remaining attempts of EX-13', () => {
    expect(errorMessage('EX-13', { attempts: 3 })).toBe('PIN incorrecto. Le quedan 3 intentos.');
  });

  it('uses the singular in EX-13 with 1 attempt left', () => {
    expect(errorMessage('EX-13', { attempts: 1 })).toBe('PIN incorrecto. Le queda 1 intento.');
  });

  it('adds the support contact to EX-20 only when it is configured', () => {
    expect(errorMessage('EX-20', { supportContact: null })).toBe(
      'Hubo un error con la conexión. Comuníquese con soporte.',
    );
    expect(errorMessage('EX-20', { supportContact: 'soporte@ejemplo.test' })).toBe(
      'Hubo un error con la conexión. Comuníquese con soporte. soporte@ejemplo.test',
    );
  });

  it('adds the support contact to N-20 only when it is configured', () => {
    expect(errorMessage('N-20', { supportContact: null })).toBe(
      'Su cuenta está desactivada. Comuníquese con soporte.',
    );
    expect(errorMessage('N-20', { supportContact: 'soporte@ejemplo.test' })).toBe(
      'Su cuenta está desactivada. Comuníquese con soporte. soporte@ejemplo.test',
    );
  });
});
