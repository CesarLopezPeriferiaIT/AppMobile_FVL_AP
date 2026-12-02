/**
 * Tests for the installation marker kept as a file in the documents directory.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { File, Paths } from 'expo-file-system';

import { createDocumentInstallationMarker } from '../../../../src/features/authentication/infrastructure/document-installation-marker';

jest.mock('expo-file-system', () => ({
  Paths: { document: 'file:///documents/' },
  File: jest.fn(),
}));

type FakeFile = { exists: boolean; readonly create: jest.Mock<void, []> };

const fakeFile = (exists: boolean): FakeFile => {
  const file: FakeFile = {
    exists,
    create: jest.fn(() => {
      file.exists = true;
    }),
  };
  return file;
};

describe('createDocumentInstallationMarker', () => {
  it('uses a file in the documents directory by default', async () => {
    const file = fakeFile(true);
    jest.mocked(File).mockImplementation(() => file as never);
    expect(await createDocumentInstallationMarker().exists()).toBe(true);
    expect(File).toHaveBeenCalledWith(Paths.document, 'fvl-installation.marker');
  });

  it('reports a missing marker and creates it once', async () => {
    const file = fakeFile(false);
    const marker = createDocumentInstallationMarker(() => file);
    expect(await marker.exists()).toBe(false);
    await marker.create();
    await marker.create();
    expect(file.create).toHaveBeenCalledTimes(1);
    expect(await marker.exists()).toBe(true);
  });

  it('reports file system failures as storage', async () => {
    const marker = createDocumentInstallationMarker(() => {
      throw new Error('sandbox unavailable');
    });
    await expect(marker.exists()).rejects.toMatchObject({ code: 'storage' });
    await expect(marker.create()).rejects.toMatchObject({ code: 'storage' });
  });
});
