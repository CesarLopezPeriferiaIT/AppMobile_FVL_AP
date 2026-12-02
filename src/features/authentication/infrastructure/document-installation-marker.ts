/**
 * Installation marker kept as an empty file in the app documents directory
 * (expo-file-system). The operating system deletes that directory when the app
 * is uninstalled, unlike the iOS Keychain.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { File, Paths } from 'expo-file-system';

import { asStorageError } from '../../../core/storage/secure-storage';
import type { InstallationMarker } from '../application/ports';

const MARKER_FILE_NAME = 'fvl-installation.marker';

type MarkerFile = { readonly exists: boolean; readonly create: () => void };

const markerFile = (): MarkerFile => new File(Paths.document, MARKER_FILE_NAME);

const guarded = async <T>(operation: () => T): Promise<T> => {
  try {
    return operation();
  } catch (error) {
    throw asStorageError(error);
  }
};

export const createDocumentInstallationMarker = (
  open: () => MarkerFile = markerFile,
): InstallationMarker => ({
  exists: () => guarded(() => open().exists),
  create: () =>
    guarded(() => {
      const file = open();
      if (!file.exists) {
        file.create();
      }
    }),
});
