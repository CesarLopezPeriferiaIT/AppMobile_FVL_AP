/**
 * Temporary debug log of HTTP requests (dev and EXPO_PUBLIC_HTTP_LOG only): method, path,
 * status and duration, never bodies or headers.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { AxiosError, AxiosResponse, InternalAxiosRequestConfig } from 'axios';

import { readErrorCode } from './api-envelope';

export type HttpLogEnvironment = {
  readonly EXPO_PUBLIC_APP_ENV?: string;
  readonly EXPO_PUBLIC_HTTP_LOG?: string;
};

export type HttpLogEvent = 'api-key-renewal' | 'token-refresh' | 'retry-after-401';

export type HttpLog = {
  readonly started: (config: InternalAxiosRequestConfig) => void;
  readonly finished: (response: AxiosResponse) => void;
  readonly failed: (error: AxiosError) => void;
  readonly event: (name: HttpLogEvent, config?: InternalAxiosRequestConfig) => void;
};

export type HttpLogDeps = {
  readonly enabled: boolean;
  readonly write?: (line: string) => void;
  readonly now?: () => number;
};

const startedAt = new WeakMap<object, number>();

const HOST = /^[a-z][a-z0-9+.-]*:\/\/[^/]+/i;

export const isHttpLogEnabled = (environment: HttpLogEnvironment): boolean =>
  environment.EXPO_PUBLIC_APP_ENV === 'dev' && environment.EXPO_PUBLIC_HTTP_LOG === 'true';

const pathOf = (config: InternalAxiosRequestConfig | undefined): string => {
  const url = (config?.url ?? '').split('?')[0] ?? '';
  if (HOST.test(url)) {
    return url.replace(HOST, '') || '/';
  }
  const base = (config?.baseURL ?? '').replace(HOST, '').replace(/\/+$/, '');
  return `${base}/${url.replace(/^\/+/, '')}`;
};

const methodOf = (config: InternalAxiosRequestConfig | undefined): string =>
  (config?.method ?? 'get').toUpperCase();

const clock = (at: number): string => new Date(at).toTimeString().slice(0, 8);

const SILENT: HttpLog = {
  started: () => undefined,
  finished: () => undefined,
  failed: () => undefined,
  event: () => undefined,
};

export const createHttpLog = ({
  enabled,
  write = (line) => console.log(line),
  now = Date.now,
}: HttpLogDeps): HttpLog => {
  if (!enabled) {
    return SILENT;
  }
  const prefix = (at: number, config: InternalAxiosRequestConfig | undefined): string =>
    `[HTTP] ${clock(at)} ${methodOf(config)} ${pathOf(config)}`;
  const outcome = (config: InternalAxiosRequestConfig | undefined, status: number): string => {
    const at = now();
    const start = config ? startedAt.get(config) : undefined;
    return `${prefix(at, config)} -> ${status}${start === undefined ? '' : ` ${at - start}ms`}`;
  };
  return {
    started: (config) => {
      startedAt.set(config, now());
    },
    finished: (response) => write(outcome(response.config, response.status)),
    failed: (error) => {
      if (!error.response) {
        write(`${prefix(now(), error.config)} -> NETWORK_ERROR`);
        return;
      }
      const codigo = readErrorCode(error.response.data);
      write(`${outcome(error.config, error.response.status)}${codigo ? ` codigo=${codigo}` : ''}`);
    },
    event: (name, config) =>
      write(
        `[HTTP] ${clock(now())} ${name}${config ? ` ${methodOf(config)} ${pathOf(config)}` : ''}`,
      ),
  };
};

export const defaultHttpLog = (): HttpLog =>
  createHttpLog({
    enabled: isHttpLogEnabled({
      EXPO_PUBLIC_APP_ENV: process.env.EXPO_PUBLIC_APP_ENV,
      EXPO_PUBLIC_HTTP_LOG: process.env.EXPO_PUBLIC_HTTP_LOG,
    }),
  });
