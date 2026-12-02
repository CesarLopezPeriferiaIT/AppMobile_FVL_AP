/**
 * Email code endpoints of the backend (POST /auth/login and /auth/login/code), including the
 * temporary registered email probe.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { AxiosInstance } from 'axios';
import * as Crypto from 'expo-crypto';

import { isAppError } from '../../../core/errors/app-error';
import { invalidResponse, isRecord, readEnvelopeData } from '../../../core/network/api-envelope';
import type { EmailCodeRepository, EmailCodeSignInResult } from '../application/ports';
import { parseSession } from './credentials-auth-repository';
import { postJson } from './http-request';

const REQUEST_CODE_PATH = '/auth/login';
const VERIFY_CODE_PATH = '/auth/login/code';
const REGISTERED_EMAIL_CODE = 'CODIGO_ACCESO_INVALIDO';
const PROBE_CODE_RANGE = 1_000_000;
const PROBE_CODE_LENGTH = 6;

export const randomProbeCode = async (): Promise<string> => {
  const bytes = await Crypto.getRandomBytesAsync(4);
  const value = bytes.reduce((total, byte) => total * 256 + byte, 0) % PROBE_CODE_RANGE;
  return String(value).padStart(PROBE_CODE_LENGTH, '0');
};

export type HttpEmailCodeRepositoryDeps = {
  readonly http: AxiosInstance;
  readonly now: () => number;
  readonly probeCode?: () => Promise<string>;
};

// DEUDA TEMPORAL: el sondeo con un código aleatorio distingue el correo no registrado hasta que /auth/login lo informe.
export const createHttpEmailCodeRepository = ({
  http,
  now,
  probeCode = randomProbeCode,
}: HttpEmailCodeRepositoryDeps): EmailCodeRepository => {
  const requestCode = async (email: string): Promise<void> => {
    const data = readEnvelopeData(await postJson(http, REQUEST_CODE_PATH, { email }));
    if (!isRecord(data) || data.correo_enviado !== true) {
      throw invalidResponse();
    }
  };
  const verifyCode = async (email: string, code: string): Promise<EmailCodeSignInResult> => ({
    ...parseSession(await postJson(http, VERIFY_CODE_PATH, { email, codigo: code }), now()),
    isNewAccount: false,
  });
  return {
    requestCode,
    verifyCode,
    startSignIn: async (email) => {
      await requestCode(email);
      try {
        return { kind: 'signed-in', session: await verifyCode(email, await probeCode()) };
      } catch (error) {
        if (isAppError(error) && error.serverCode === REGISTERED_EMAIL_CODE) {
          return { kind: 'code-sent' };
        }
        throw error;
      }
    },
  };
};
