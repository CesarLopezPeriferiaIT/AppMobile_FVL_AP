import { createDecipheriv } from 'node:crypto';
import {
  DEVICE_SYNC_PROFILE,
  PLAIN_SYNC_PROFILE,
  getSyncProtectionProfile,
  protectDeviceOperation,
  protectPlainOperation,
} from '../../../../src/features/atencion-parto/infrastructure/sync-protection';
import { secureStorage } from '../../../../src/core/storage/secure-storage';
import type { VisitOperation } from '../../../../src/features/atencion-parto/domain/sync-contract';

jest.mock('../../../../src/core/storage/secure-storage', () => ({
  secureStorage: { getItem: jest.fn(), setItem: jest.fn() },
}));
jest.mock('expo-crypto', () => {
  const crypto = jest.requireActual<typeof import('node:crypto')>('node:crypto');
  function handle(bytes: Buffer) {
    return { bytes, encoded: async () => bytes.toString('hex') };
  }
  return {
    CryptoDigestAlgorithm: { SHA256: 'sha256' },
    AESKeySize: { AES256: 256 },
    digestStringAsync: async (_: string, value: string) =>
      crypto.createHash('sha256').update(value).digest('hex'),
    AESEncryptionKey: {
      generate: async () => handle(crypto.randomBytes(32)),
      import: async (hex: string) => handle(Buffer.from(hex, 'hex')),
    },
    aesEncryptAsync: async (value: Uint8Array, key: { bytes: Buffer }) => {
      const nonce = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key.bytes, nonce);
      const data = Buffer.concat([cipher.update(value), cipher.final()]);
      return {
        iv: async () => nonce,
        tag: async () => cipher.getAuthTag(),
        ciphertext: async () => data,
      };
    },
  };
});
it('sends readable JSON by default in every environment; device and off stay available', () => {
  const before = process.env.EXPO_PUBLIC_AP_SYNC_PROTECTION;
  try {
    delete process.env.EXPO_PUBLIC_AP_SYNC_PROTECTION;
    expect(getSyncProtectionProfile()).toBe('plain');
    process.env.EXPO_PUBLIC_AP_SYNC_PROTECTION = '';
    expect(getSyncProtectionProfile()).toBe('plain');
    process.env.EXPO_PUBLIC_AP_SYNC_PROTECTION = 'plain';
    expect(getSyncProtectionProfile()).toBe('plain');
    process.env.EXPO_PUBLIC_AP_SYNC_PROTECTION = 'device';
    expect(getSyncProtectionProfile()).toBe('device');
    process.env.EXPO_PUBLIC_AP_SYNC_PROTECTION = 'off';
    expect(getSyncProtectionProfile()).toBe('off');
    process.env.EXPO_PUBLIC_AP_SYNC_PROTECTION = 'docker-e2e';
    expect(() => getSyncProtectionProfile()).toThrow('AP_SYNC_PROTECTION_INVALID');
  } finally {
    if (before === undefined) delete process.env.EXPO_PUBLIC_AP_SYNC_PROTECTION;
    else process.env.EXPO_PUBLIC_AP_SYNC_PROTECTION = before;
  }
});
const operation: VisitOperation = {
  schemaVersion: 1,
  opId: 'op',
  visitId: 'id',
  type: 'CREATE_VISIT',
  baseVersion: null,
  payload: {
    episodeId: 'episode',
    ruleSetId: 'r',
    openedAt: '2026-12-10',
    screenId: 'P-01',
    fields: { presentacion: 'Cefálica' },
  },
  snapshot: {
    subject: 'owner',
    id: 'id',
    episodeId: 'episode',
    ruleSetId: 'r',
    siteId: 'ap-e2e',
    openedAt: '2026-12-10',
    updatedAt: '2026-12-10T12:00:00Z',
    screen: 'P-02',
    revision: 1,
    fields: { presentacion: 'Cefálica' },
    eligible: true,
    completed: false,
    closed: false,
    serverVersion: null,
  },
};
it('encrypts three separate parts and reuses the secure account key across operations', async () => {
  const raw = await protectDeviceOperation(operation, 'owner');
  expect(raw).not.toContain('Cefálica');
  const [name, hex] = jest.mocked(secureStorage.setItem).mock.calls[0]!;
  expect(name).not.toContain('owner');
  jest.mocked(secureStorage.getItem).mockResolvedValue(hex);
  const parsed = JSON.parse(raw);
  expect(parsed.protectedPayload.profile).toBe(DEVICE_SYNC_PROFILE);
  for (const part of [parsed.protectedPayload, parsed.protectedSnapshot, parsed.protectedSummary]) {
    const bytes = Buffer.from(part.value, 'base64');
    const decipher = createDecipheriv(
      'aes-256-gcm',
      Buffer.from(hex, 'hex'),
      bytes.subarray(0, 12),
    );
    decipher.setAuthTag(bytes.subarray(12, 28));
    const decoded = JSON.parse(
      Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString(),
    );
    expect(decoded).toMatchObject(
      part === parsed.protectedPayload
        ? operation.payload
        : part === parsed.protectedSnapshot
          ? operation.snapshot!
          : { visitId: 'id' },
    );
  }
  const second = JSON.parse(
    await protectDeviceOperation(
      { ...operation, payload: { ...operation.payload, eventType: 'AP_STEP_SAVED' } },
      'owner',
    ),
  );
  expect(second.protectedPayload.keyId).toBe(parsed.protectedPayload.keyId);
  expect(second.protectedPayload.value).not.toBe(parsed.protectedPayload.value);
  expect(secureStorage.setItem).toHaveBeenCalledTimes(1);
});
it('rejects legacy and inconsistent snapshots before sending', async () => {
  const { snapshot, ...legacy } = operation;
  await expect(protectDeviceOperation(legacy, 'owner')).rejects.toThrow('AP_SNAPSHOT_MISSING');
  for (const field of ['subject', 'id', 'episodeId', 'ruleSetId']) {
    await expect(
      protectDeviceOperation(
        { ...operation, snapshot: { ...snapshot!, [field]: 'wrong' } },
        'owner',
      ),
    ).rejects.toThrow('AP_SNAPSHOT_MISMATCH');
  }
});
it('plain profile: the server can read the three parts as UTF-8 JSON, without a key', async () => {
  const raw = await protectPlainOperation(operation, 'owner');
  const parsed = JSON.parse(raw);
  const decode = (part: { value: string }) =>
    JSON.parse(Buffer.from(part.value, 'base64').toString('utf8'));
  for (const part of [parsed.protectedPayload, parsed.protectedSnapshot, parsed.protectedSummary]) {
    expect(part).toMatchObject({
      profile: PLAIN_SYNC_PROFILE,
      mediaType: 'application/json',
      encoding: 'base64',
      keyId: null,
    });
  }
  expect(decode(parsed.protectedPayload)).toEqual(operation.payload);
  expect(decode(parsed.protectedSnapshot)).toEqual(operation.snapshot);
  expect(decode(parsed.protectedSummary)).toMatchObject({ visitId: 'id', screen: 'P-02' });
  // Las tildes llegan intactas (UTF-8) y no se usa el almacén seguro.
  expect(decode(parsed.protectedPayload).fields.presentacion).toBe('Cefálica');
  jest.mocked(secureStorage.getItem).mockClear();
  await protectPlainOperation(operation, 'owner');
  expect(secureStorage.getItem).not.toHaveBeenCalled();
  const large = {
    ...operation,
    payload: { ...operation.payload, fields: { nota: 'x'.repeat(20000) } },
  };
  expect(
    decode(JSON.parse(await protectPlainOperation(large, 'owner')).protectedPayload).fields.nota,
  ).toHaveLength(20000);
  await expect(
    protectPlainOperation({ ...operation, snapshot: undefined }, 'owner'),
  ).rejects.toThrow('AP_SNAPSHOT_MISSING');
});
