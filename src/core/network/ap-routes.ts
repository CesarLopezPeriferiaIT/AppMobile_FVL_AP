/**
 * Where each AP service is published. `unified`: every service hangs from the Login base URL
 * (/backend/{env}/v1/ap/...). `per-service`: the gateway gives each service its own base and
 * drops the /ap prefix (/ap-atenciones/{env}/v1/...).
 */

export type ApRouteStyle = 'unified' | 'per-service';

export type ApRoute = { readonly baseUrl: string; readonly path: string };
export type ApRouteResolver = (path: string) => ApRoute | null;

const SERVICES: readonly (readonly [segment: string, service: string])[] = [
  ['session', 'ap-atenciones'],
  ['visits', 'ap-atenciones'],
  ['sync', 'ap-atenciones'],
  ['rule-sets', 'ap-reglas-clinicas'],
  ['content-bundles', 'ap-contenidos'],
  ['content-items', 'ap-contenidos'],
];

// El host es siempre el de EXPO_PUBLIC_API_HOST: el token y la API Key nunca salen hacia otro origen.
export const createPerServiceRoutes =
  (host: string, appEnvironment: string, apiVersion: string): ApRouteResolver =>
  (path) => {
    const segment = /^\/ap\/([^/?]+)/.exec(path)?.[1];
    const service = SERVICES.find(([name]) => name === segment)?.[1];
    return service
      ? { baseUrl: `${host}/${service}/${appEnvironment}/${apiVersion}`, path: path.slice(3) }
      : null;
  };
