/**
 * In-memory backend for composition tests: answers the real envelopes with fictitious
 * values and records every request.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { Environment } from '../../src/core/config/environment';
import {
  LOGIN_CODE,
  LOGOUT_RESPONSE,
  REFRESH_RESPONSE,
  REQUEST_CODE_RESPONSE,
  serverError,
  sessionData,
  successEnvelope,
} from './backend-fixtures';
import { createRecordingAdapter, type RecordedRequest, type Responder } from './fakes';

export type Reply = Awaited<ReturnType<Responder>>;
export type Route = (request: RecordedRequest) => Reply;

export const TEST_ENVIRONMENT: Environment = {
  appEnvironment: 'qas',
  apiBaseUrl: 'https://api.ejemplo.test/backend/qas/v1',
};

export const createInMemoryBackend = () => {
  let issued = 0;
  let logins = 0;
  const unregistered = new Set<string>();
  const routes: Record<string, Route> = {
    '/installations/register': () => {
      issued += 1;
      return { status: 201, data: successEnvelope({ api_key: `api-key-${issued}` }) };
    },
    '/auth/login': () => ({ status: 200, data: REQUEST_CODE_RESPONSE }),
    '/auth/login/code': (request) => {
      const { email, codigo } = request.data as { email: string; codigo: string };
      if (unregistered.has(email)) {
        return serverError('CODIGO_ACCESO_NO_EXISTE');
      }
      if (codigo !== LOGIN_CODE) {
        return serverError('CODIGO_ACCESO_INVALIDO');
      }
      logins += 1;
      const session =
        logins === 1
          ? sessionData()
          : sessionData({ access: `acceso-sesion-${logins}`, refresh: `refresh-sesion-${logins}` });
      return {
        status: 200,
        data: successEnvelope({ ...session, usuario: { ...session.usuario, email } }),
      };
    },
    '/auth/refresh': () => ({ status: 200, data: REFRESH_RESPONSE }),
    '/auth/logout': () => ({ status: 200, data: LOGOUT_RESPONSE }),
  };
  const recording = createRecordingAdapter(async (request) => {
    const route = routes[request.url ?? ''];
    return route ? route(request) : { status: 404, data: null };
  });
  const calls = (url: string): RecordedRequest[] =>
    recording.requests.filter((request) => request.url === url);
  return {
    routes,
    calls,
    unregistered,
    requests: recording.requests,
    adapter: recording.adapter,
  };
};
