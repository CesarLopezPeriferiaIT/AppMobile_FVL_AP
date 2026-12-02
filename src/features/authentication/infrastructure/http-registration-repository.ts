/**
 * Registration endpoints of the backend (POST /auth/register and /auth/confirm-email).
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { AxiosInstance } from 'axios';

import { invalidResponse, isRecord, readEnvelopeData } from '../../../core/network/api-envelope';
import type { RegistrationRepository } from '../application/ports';
import { postJson } from './http-request';

const REGISTER_PATH = '/auth/register';
const CONFIRM_EMAIL_PATH = '/auth/confirm-email';

export type HttpRegistrationRepositoryDeps = {
  readonly http: AxiosInstance;
};

export const createHttpRegistrationRepository = ({
  http,
}: HttpRegistrationRepositoryDeps): RegistrationRepository => ({
  register: async (registration) => {
    const data = readEnvelopeData(
      await postJson(http, REGISTER_PATH, {
        email: registration.email,
        tyc: registration.termsAccepted,
        codigo_departamento: registration.departmentCode,
        codigo_municipio: registration.municipalityCode,
        codigo_rol: registration.roleCode,
      }),
    );
    if (!isRecord(data) || !isRecord(data.usuario) || data.correo_confirmacion_enviado !== true) {
      throw invalidResponse();
    }
  },
  confirmEmail: async (email, code) => {
    readEnvelopeData(await postJson(http, CONFIRM_EMAIL_PATH, { email, codigo: code }));
  },
});
