/**
 * JSON GET and POST helpers that turn every HTTP failure into an application error.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { AxiosInstance, AxiosRequestConfig } from 'axios';

import { isAppError } from '../../../core/errors/app-error';
import { mapHttpError } from '../../../core/network/map-http-error';

const toAppError = (error: unknown): Error => (isAppError(error) ? error : mapHttpError(error));

export const postJson = async (
  http: AxiosInstance,
  path: string,
  body: object | undefined,
  config: AxiosRequestConfig = {},
): Promise<unknown> => {
  try {
    const response = await http.post<unknown>(path, body, {
      ...config,
      headers: { 'Content-Type': 'application/json', ...config.headers },
    });
    return response.data;
  } catch (error) {
    throw toAppError(error);
  }
};

export const getJson = async (
  http: AxiosInstance,
  path: string,
  params?: Readonly<Record<string, string>>,
): Promise<unknown> => {
  try {
    const response = await http.get<unknown>(path, params ? { params } : {});
    return response.data;
  } catch (error) {
    throw toAppError(error);
  }
};
