/**
 * Catalog of user messages by ID (EX-xx from the approved FVL file, N-xx pending approval).
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { SUPPORT_CONTACT } from '../config/support';

const ONE_ATTEMPT_LEFT = 'PIN incorrecto. Le queda 1 intento.';

const TEMPLATES = {
  'EX-02': 'El correo no tiene un formato válido. Ejemplo: nombre@dominio.com',
  'EX-03': 'Este usuario ya existe.',
  'EX-05': 'No hay conexión a internet. Para registrarse necesita conexión.',
  'EX-07': 'Se envió correo para confirmación de correo',
  'EX-11': 'Los PIN no coinciden. Intente de nuevo.',
  'EX-12': 'El PIN es muy simple (por ejemplo 1111 o 1234). Elija otro.',
  'EX-13': 'PIN incorrecto. Le quedan {attempts} intentos.',
  'EX-14': 'PIN bloqueado. Ingrese con su correo y cree un PIN nuevo.',
  'EX-15': 'Su PIN venció. Ingrese con su correo y cree un PIN nuevo.',
  'EX-17': 'Usuario no registrado.',
  'EX-18': 'No se pudo verificar que usted no es un robot. Intente de nuevo.',
  'EX-19': 'No hay conexión a internet.',
  'EX-20': 'Hubo un error con la conexión. Comuníquese con soporte.{contact}',
  'EX-21': 'Tiempo de espera agotado. Verifique su conexión e intente de nuevo.',
  'EX-24': 'Para usar la aplicación debe aceptar los términos y condiciones.',
  'N-01': 'El código no es correcto. Intente de nuevo.',
  'N-02': 'El código venció. Solicite uno nuevo.',
  'N-03': 'Superó el número de intentos. Solicite un código nuevo.',
  'N-04': 'Espere unos momentos antes de solicitar otro código.',
  'N-05': 'Su sesión venció. Ingrese con su correo para continuar.',
  'N-06': 'Ingrese su correo electrónico.',
  'N-07': 'No fue posible acceder al almacenamiento seguro del dispositivo. Intente de nuevo.',
  'N-08': 'El PIN debe tener 4 dígitos.',
  'N-09':
    'No fue posible cerrar la sesión en este dispositivo. Su sesión sigue abierta; intente de nuevo.',
  'N-10': 'Ocurrió un error inesperado. Intente de nuevo.',
  'N-11': 'Revise los datos e intente de nuevo.',
  'N-12': 'No fue posible enviar el código. Intente de nuevo.',
  'N-13': 'No fue posible validar el código. Intente de nuevo.',
  'N-14': 'No fue posible reenviar el código. Intente de nuevo.',
  'N-15': 'No fue posible abrir el ingreso con correo. Intente de nuevo.',
  'N-16':
    'La aplicación no puede iniciar porque falta una variable de configuración o su valor no es válido.',
  'N-18': 'Su correo quedó confirmado.',
  'N-20': 'Su cuenta está desactivada. Comuníquese con soporte.{contact}',
  'N-21': 'Le enviamos un código al correo ingresado.',
  'N-22': 'Seleccione su rol.',
  'N-23': 'Seleccione su departamento.',
  'N-24': 'Seleccione su municipio.',
  'N-25': 'Para usar la aplicación debe autorizar el tratamiento de sus datos personales.',
} as const;

export type ErrorMessageId = keyof typeof TEMPLATES;

export const ERROR_MESSAGE_IDS = Object.keys(TEMPLATES) as ErrorMessageId[];

export type ErrorMessageParams = {
  readonly attempts?: number;
  readonly supportContact?: string | null;
};

export const errorMessage = (id: ErrorMessageId, params: ErrorMessageParams = {}): string => {
  const contact = params.supportContact === undefined ? SUPPORT_CONTACT : params.supportContact;
  if (id === 'EX-13' && params.attempts === 1) {
    return ONE_ATTEMPT_LEFT;
  }
  return TEMPLATES[id]
    .replace('{attempts}', String(params.attempts ?? ''))
    .replace('{contact}', contact ? ` ${contact}` : '');
};
