/**
 * Fixtures with the exact shape of the real backend responses (success and
 * error envelopes) and fictitious values, one per response the app handles.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

// Valores ficticios: ningún token, correo ni UUID corresponde a datos reales.
const FIXTURE_USER_UUID = '0b6f3c1e-2d4a-4c8e-9f10-1a2b3c4d5e6f';
export const FIXTURE_EMAIL = 'persona.prueba@ejemplo.test';

export const sessionData = (
  overrides: { readonly access?: string; readonly refresh?: string; readonly estado?: string } = {},
) => ({
  token_acceso: overrides.access ?? 'acceso-ficticio-1',
  token_refresh: overrides.refresh ?? 'refresh-ficticio-1',
  token_type: 'Bearer',
  expires_in: 900,
  refresh_expires_at: '2026-12-12T15:30:00.000Z',
  usuario: {
    uuid: FIXTURE_USER_UUID,
    email: FIXTURE_EMAIL,
    estado: overrides.estado ?? 'A',
    tyc: true,
    fechaCreacion: '2026-01-15T10:00:00.000Z',
    fechaModificacion: '2026-11-01T08:20:00.000Z',
  },
});

export const successEnvelope = (data: unknown) => ({
  message: 'Operation completed',
  error: null,
  code: 0,
  data,
});

export const REFRESH_RESPONSE = successEnvelope(
  sessionData({ access: 'acceso-ficticio-2', refresh: 'refresh-ficticio-2' }),
);

export const REGISTER_RESPONSE = successEnvelope({ api_key: 'api-key-ficticia-1' });

export const LOGOUT_RESPONSE = successEnvelope(null);

export const LOGIN_CODE = '123456';

export const REQUEST_CODE_RESPONSE = successEnvelope({ correo_enviado: true });

export const LOGIN_CODE_RESPONSE = successEnvelope(sessionData());

export const ROLES_RESPONSE = successEnvelope({
  roles: [
    { codigo: 1, nombre: 'Medico General', area_servicio: 'Urgencias' },
    { codigo: 5, nombre: 'Partera', area_servicio: 'Atención a usuario' },
  ],
});

export const DEPARTMENTS_RESPONSE = successEnvelope({
  departamentos: [
    { codigo: '05', nombre: 'Antioquia' },
    { codigo: '76', nombre: 'Valle del Cauca' },
  ],
});

export const MUNICIPALITIES_RESPONSE = successEnvelope({
  municipios: [
    { codigo: '76001', nombre: 'Cali', codigo_departamento: '76' },
    { codigo: '76109', nombre: 'Buenaventura', codigo_departamento: '76' },
  ],
});

const publicUser = (estado: 'A' | 'C') => ({
  uuid: FIXTURE_USER_UUID,
  email: FIXTURE_EMAIL,
  estado,
  tyc: true,
  fecha_creacion: '2026-11-24T10:00:00.000Z',
  fecha_modificacion: '2026-11-24T10:00:00.000Z',
});

export const ACCOUNT_REGISTERED_RESPONSE = successEnvelope({
  usuario: publicUser('C'),
  correo_confirmacion_enviado: true,
});

export const EMAIL_CONFIRMED_RESPONSE = successEnvelope({ usuario: publicUser('A') });

// Estado HTTP de cada código (los del servidor; la app decide solo por `codigo`).
export const SERVER_ERROR_STATUS = {
  VALIDACION_FALLIDA: 400,
  CATALOGO_INVALIDO: 400,
  CODIGO_CONFIRMACION_INVALIDO: 400,
  CODIGO_CONFIRMACION_VENCIDO: 400,
  CODIGO_CONFIRMACION_INVALIDADO: 429,
  CREDENCIALES_INVALIDAS: 401,
  CUENTA_POR_CONFIRMAR: 403,
  CUENTA_INACTIVA: 403,
  CUENTA_NO_ACTIVA: 403,
  CUENTA_DESACTIVADA: 403,
  RATE_LIMIT_EXCEDIDO: 429,
  USUARIO_YA_EXISTE: 409,
  CUENTA_YA_CONFIRMADA: 409,
  USUARIO_NO_ENCONTRADO: 404,
  CODIGO_ACCESO_INVALIDO: 401,
  CODIGO_ACCESO_VENCIDO: 401,
  CODIGO_ACCESO_INVALIDADO: 401,
  CODIGO_ACCESO_NO_EXISTE: 401,
  TOKEN_INVALIDO: 401,
  TOKEN_REQUERIDO: 401,
  SESION_INVALIDA: 401,
  API_KEY_REQUERIDA: 401,
  API_KEY_INVALIDA: 401,
  API_KEY_REVOCADA: 401,
  API_KEY_SIN_PERMISO: 403,
  ERROR_INTERNO: 500,
} as const;

export type ServerErrorCode = keyof typeof SERVER_ERROR_STATUS;

export const SERVER_ERROR_CODES = Object.keys(SERVER_ERROR_STATUS) as ServerErrorCode[];

export const errorEnvelope = (codigo: string, status: number) => ({
  message: 'Request failed (english, unstable)',
  error: { codigo, detalles: ['detail in english that the app must ignore'] },
  code: status,
  data: null,
});

// Respuesta lista para el adaptador de pruebas de axios.
export const serverError = (codigo: ServerErrorCode) => ({
  status: SERVER_ERROR_STATUS[codigo],
  data: errorEnvelope(codigo, SERVER_ERROR_STATUS[codigo]),
});
