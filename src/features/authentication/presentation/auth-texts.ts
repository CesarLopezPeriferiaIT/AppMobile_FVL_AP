/**
 * Titles and labels of the authentication screens, kept apart from the message catalog.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export const AUTH_TEXTS = {
  emailLabel: 'Correo electrónico',
  sendCode: 'Enviar código',
  register: 'Registrarme',
  backToPin: 'Volver al PIN',
  codeTitle: 'Revisa tu correo',
  codeLabel: 'Código',
  codeHint: (length: number, email: string): string =>
    `Escribe el código de ${length} caracteres que enviamos a ${email}.`,
  resendCode: 'Reenviar código',
  resendCodeIn: (countdown: string): string => `Reenviar código en ${countdown}`,
  confirmCode: 'Confirmar',
  signIn: 'Ingresar',
  changeEmail: 'Cambiar correo',
  roleLabel: 'Rol',
  departmentLabel: 'Departamento',
  municipalityLabel: 'Municipio',
  retry: 'Reintentar',
  back: 'Volver',
  createPin: 'Crea tu PIN',
  confirmPin: 'Confirma tu PIN',
  enterPin: 'Introduce tu PIN',
  useEmail: 'Usar correo',
  exitDialog: 'Salir',
  continueDialog: 'Continuar',
  closeWithoutAccepting: 'Cerrar sin aceptar',
  close: 'Cerrar',
  closeNamed: (name: string): string => `Cerrar ${name}`,
  digitKey: (digit: string): string => `Dígito ${digit}`,
  deleteDigit: 'Borrar último dígito',
  signInToSync: 'Iniciar sesión para sincronizar',
  signInShort: 'Iniciar sesión',
} as const;
