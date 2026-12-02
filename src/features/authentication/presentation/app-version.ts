/**
 * Version label of the login, read from the running build so it never drifts
 * from the version in app.config.ts.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import Constants from 'expo-constants';

import { brand } from '../../../core/theme';

export const toVersionLabel = (version: string | undefined): string | null =>
  version ? `Versión ${version} (${brand.releaseStage})` : null;

export const appVersionLabel = (): string | null => toVersionLabel(Constants.expoConfig?.version);
