/**
 * Registers the installation (POST /installations/register) and keeps its API key: reuses it,
 * registers when missing and renews it once when rejected.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { AxiosInstance } from 'axios';

import { isAppError } from '../errors/app-error';
import { invalidResponse, isRecord, readEnvelopeData } from '../network/api-envelope';
import { mapHttpError } from '../network/map-http-error';
import { singleFlight } from '../network/single-flight';
import type { InstallationKeyStore } from './installation-key-store';

const REGISTER_PATH = '/installations/register';
const CLIENT_TYPE = 'mobile';

export type InstallationKeys = {
  // La llave guardada o, si no hay, una recién registrada.
  readonly ensure: () => Promise<string>;
  // Borra la llave y registra otra; varias llamadas simultáneas comparten un solo registro.
  readonly renew: () => Promise<string>;
};

export type InstallationKeysDeps = {
  readonly http: AxiosInstance;
  readonly store: InstallationKeyStore;
  readonly appName: string;
};

const parseApiKey = (body: unknown): string => {
  const data = readEnvelopeData(body);
  if (!isRecord(data) || typeof data.api_key !== 'string' || data.api_key.length === 0) {
    throw invalidResponse();
  }
  return data.api_key;
};

export const createInstallationKeys = ({
  http,
  store,
  appName,
}: InstallationKeysDeps): InstallationKeys => {
  const register = async (): Promise<string> => {
    try {
      const response = await http.post<unknown>(
        REGISTER_PATH,
        { nombre: appName, tipo_cliente: CLIENT_TYPE },
        { headers: { 'Content-Type': 'application/json' } },
      );
      const apiKey = parseApiKey(response.data);
      await store.save(apiKey);
      return apiKey;
    } catch (error) {
      throw isAppError(error) ? error : mapHttpError(error);
    }
  };
  const registerOnce = singleFlight(register);

  return {
    ensure: async () => (await store.load()) ?? registerOnce(),
    renew: singleFlight(async () => {
      await store.clear();
      return registerOnce();
    }),
  };
};
