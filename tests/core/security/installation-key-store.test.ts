/**
 * Tests for the installation API key store.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createInstallationKeyStore } from '../../../src/core/security/installation-key-store';
import { createFakeSecureStorage } from '../../support/fakes';

describe('createInstallationKeyStore', () => {
  it('returns null when no key was issued yet', async () => {
    expect(await createInstallationKeyStore(createFakeSecureStorage()).load()).toBeNull();
  });

  it('saves, loads and clears the key under a single secure entry', async () => {
    const storage = createFakeSecureStorage();
    const store = createInstallationKeyStore(storage);
    await store.save('key-123');
    expect(await store.load()).toBe('key-123');
    expect([...storage.values.keys()]).toEqual(['fvl.installation-api-key']);
    await store.clear();
    expect(await store.load()).toBeNull();
  });
});
