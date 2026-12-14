/**
 * Ed25519 verification of the offline permit.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { ed25519 } from '@noble/curves/ed25519.js';
import type { ApSessionContext } from '../../authentication/infrastructure/ap-session-client';

const maxDurationMs = 24 * 3_600_000;
const clockToleranceMs = 60_000;
const decodeHex = (value: string) =>
  Uint8Array.from(value.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16));

export async function verifyOfflinePermit(
  context: ApSessionContext,
  environment: string,
  trustedKeys: Readonly<Record<string, string>>,
  installationBinding: string,
): Promise<(() => boolean) | null> {
  const permit = context.offlinePermit;
  if (!permit || !/^[\w.-]{1,64}$/.test(permit.keyId) ||
      !Object.hasOwn(trustedKeys, permit.keyId)) return null;
  const { issuedAt, expiresAt, signature, keyId } = permit;
  const publicKey = trustedKeys[keyId] ?? '';
  if (!/^[0-9a-f]{64}$/.test(publicKey) || !/^[0-9a-f]{128}$/.test(signature) ||
      !Number.isSafeInteger(issuedAt) || !Number.isSafeInteger(expiresAt) ||
      expiresAt <= issuedAt || expiresAt - issuedAt > maxDurationMs) return null;

  const wallStart = Date.now();
  const monotonicStart = performance.now();
  if (Math.abs(wallStart - issuedAt) > clockToleranceMs || wallStart >= expiresAt) return null;
  const claims = JSON.stringify([
    'fvl.ap.offline.v1', keyId, environment, context.subject, context.siteId,
    context.scopeHash, installationBinding, issuedAt, expiresAt,
  ]).replace(/[\u007f-\uffff]/g, (char) => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
  const bytes = Uint8Array.from(claims, (char) => char.charCodeAt(0));
  if (!ed25519.verify(decodeHex(signature), bytes, decodeHex(publicKey), { zip215: false })) return null;

  let active = true;
  return () => {
    const elapsed = performance.now() - monotonicStart;
    const wall = Date.now();
    const monotonicWall = wallStart + elapsed;
    active = active && Number.isFinite(elapsed) && elapsed >= 0 &&
      Math.abs(wall - monotonicWall) <= clockToleranceMs &&
      Math.max(wall, monotonicWall, issuedAt + elapsed) < expiresAt;
    return active;
  };
}
