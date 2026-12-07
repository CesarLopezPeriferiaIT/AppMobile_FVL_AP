import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { verifyOfflinePermit } from '../../../../src/features/atencion-parto/infrastructure/offline-permit';

it('validates a Node-issued permit and rejects tampering, another installation and expiry', async () => {
  jest.useFakeTimers();
  try {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const trustedKeys = { dev1: publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex') };
    const issuedAt = Date.now();
    const expiresAt = issuedAt + 3_600_000;
    const context = {
      subject: 'subject', siteId: 'context', scopeHash: 'a'.repeat(64),
      capabilities: [], compatibility: { sessionContractVersion: 1 as const },
    };
    const installationKey = 'test-installation-key';
    const binding = createHash('sha256').update(installationKey).digest('hex');
    const claims = JSON.stringify([
      'fvl.ap.offline.v1', 'dev1', 'dev', context.subject, context.siteId,
      context.scopeHash, binding, issuedAt, expiresAt,
    ]);
    const offlinePermit = { keyId: 'dev1', issuedAt, expiresAt,
      signature: sign(null, Buffer.from(claims), privateKey).toString('hex') };
    const session = { ...context, offlinePermit };
    const isCurrent = await verifyOfflinePermit(session, 'dev', trustedKeys, binding);
    expect(isCurrent?.()).toBe(true);
    expect(await verifyOfflinePermit(session, 'dev', trustedKeys, 'other-installation')).toBeNull();
    expect(await verifyOfflinePermit(session, 'qas', trustedKeys, binding)).toBeNull();
    expect(await verifyOfflinePermit({ ...session, offlinePermit: { ...offlinePermit, expiresAt: expiresAt + 1 } },
      'dev', trustedKeys, binding)).toBeNull();
    jest.advanceTimersByTime(3_600_000);
    expect(isCurrent?.()).toBe(false);
    jest.setSystemTime(issuedAt);
    expect(isCurrent?.()).toBe(false);
  } finally {
    jest.useRealTimers();
  }
});
