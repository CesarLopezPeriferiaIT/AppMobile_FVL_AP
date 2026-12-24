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

/**
 * Verifica la firma y la vigencia del permiso. Devuelve una función que indica si sigue vigente.
 *
 * `lastSeenAt` se pasa solo al recuperar un permiso guardado: es la última hora que registró el equipo.
 * Un permiso recién recibido debe coincidir con la hora del equipo; uno recuperado no puede usarse con
 * el reloj atrasado respecto de esa última hora.
 */
export async function verifyOfflinePermit(
  context: ApSessionContext,
  environment: string,
  trustedKeys: Readonly<Record<string, string>>,
  installationBinding: string,
  lastSeenAt?: number,
): Promise<(() => boolean) | null> {
  const permit = context.offlinePermit;
  if (!permit || !/^[\w.-]{1,64}$/.test(permit.keyId) || !Object.hasOwn(trustedKeys, permit.keyId))
    return null;
  const { issuedAt, expiresAt, signature, keyId } = permit;
  const publicKey = trustedKeys[keyId] ?? '';
  if (
    !/^[0-9a-f]{64}$/.test(publicKey) ||
    !/^[0-9a-f]{128}$/.test(signature) ||
    !Number.isSafeInteger(issuedAt) ||
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= issuedAt ||
    expiresAt - issuedAt > maxDurationMs
  )
    return null;

  const wallStart = Date.now();
  const monotonicStart = performance.now();
  if (wallStart >= expiresAt) return null;
  if (lastSeenAt === undefined) {
    if (Math.abs(wallStart - issuedAt) > clockToleranceMs) return null;
  } else if (
    !Number.isFinite(lastSeenAt) ||
    wallStart < Math.max(issuedAt, lastSeenAt) - clockToleranceMs
  ) {
    return null;
  }
  const claims = JSON.stringify([
    'fvl.ap.offline.v1',
    keyId,
    environment,
    context.subject,
    context.siteId,
    context.scopeHash,
    installationBinding,
    issuedAt,
    expiresAt,
  ]).replace(
    /[\u007f-\uffff]/g,
    (char) => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'),
  );
  const bytes = Uint8Array.from(claims, (char) => char.charCodeAt(0));
  if (!ed25519.verify(decodeHex(signature), bytes, decodeHex(publicKey), { zip215: false }))
    return null;

  let active = true;
  // Hora más avanzada vista. El contador monotónico se detiene mientras el equipo duerme, así que solo
  // sirve como mínimo de tiempo transcurrido: adelantarse es normal; atrasarse invalida el permiso.
  let latest = Math.max(wallStart, lastSeenAt ?? wallStart);
  return () => {
    const elapsed = performance.now() - monotonicStart;
    const wall = Date.now();
    latest = Math.max(latest, wallStart + elapsed);
    active =
      active &&
      Number.isFinite(elapsed) &&
      elapsed >= 0 &&
      wall >= latest - clockToleranceMs &&
      Math.max(wall, latest) < expiresAt;
    latest = Math.max(latest, wall);
    return active;
  };
}
