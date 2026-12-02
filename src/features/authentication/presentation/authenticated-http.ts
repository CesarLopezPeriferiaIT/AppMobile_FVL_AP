/**
 * Public access to the authenticated HTTP client for other features, so they
 * never import the authentication infrastructure directly.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { AxiosInstance } from 'axios';

import { getAuthServices } from '../infrastructure/auth-services';

export const getAuthenticatedHttpClient = (): AxiosInstance => getAuthServices().httpClient;
