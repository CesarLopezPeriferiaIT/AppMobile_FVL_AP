/**
 * Digest, signature and compatibility checks of rules and content packages.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { parseClinicalParameters, type ClinicalParameters } from '../domain/clinical-parameters';
import { ed25519 } from '@noble/curves/ed25519.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { CryptoDigestAlgorithm, CryptoEncoding, digest, digestStringAsync } from 'expo-crypto';
import { isRecord } from '../../../core/network/api-envelope';

export type TrustedResourceKeys = ReadonlyMap<string, Uint8Array>;

export interface RuleSetReference {
  readonly ruleSetId: string;
  readonly version: string;
  readonly siteId: string;
  readonly validFrom: string;
  readonly validUntil: string;
  readonly evaluatorCompatibility: {
    readonly engineId: string;
    readonly minimumVersion: string;
    readonly maximumVersion: string;
  };
}

export interface VerifiedRuleSet {
  readonly ruleSetId: string;
  readonly version: string;
  readonly siteId: string;
  readonly validFrom: string;
  readonly validUntil: string;
  readonly payload: Record<string, unknown>;
}

export interface VerifiedContentBundle {
  readonly bundleId: string;
  readonly version: string;
  readonly siteId: string;
  readonly validFrom: string;
  readonly validUntil: string;
  readonly items: readonly {
    readonly contentId: string;
    readonly version: string;
    readonly mediaType: string;
    readonly digest: { readonly algorithm: 'sha-256'; readonly value: string };
  }[];
}

interface RuleSetPackageCandidate {
  schemaVersion: string;
  resourceType: string;
  ruleSetId: string;
  version: string;
  siteId: string;
  publishedAt: string;
  validFrom: string;
  validUntil: string;
  minimumAppVersion: string;
  evaluatorCompatibility: {
    engineId: string;
    minimumVersion: string;
    maximumVersion: string;
  };
  digest: { algorithm: string; value: string };
  signature?: { profile: string; keyId: string; compactJws: string };
  payload: Record<string, unknown>;
}

interface ContentBundleCandidate {
  schemaVersion: string;
  bundleId: string;
  version: string;
  siteId: string;
  publishedAt: string;
  validFrom: string;
  validUntil: string;
  minimumAppVersion: string;
  items: {
    contentId: string;
    version: string;
    mediaType: string;
    digest: { algorithm: string; value: string };
  }[];
  digest: { algorithm: string; value: string };
  signature?: Record<string, unknown>;
}

const isNonBlank = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('AP_RESOURCE_INVALID');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (!isRecord(value)) throw new Error('AP_RESOURCE_INVALID');

  const entries = Object.entries(value).sort(([left], [right]) =>
    left < right ? -1 : left > right ? 1 : 0,
  );
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
}

export function parseTrustedResourceKeys(value: string | undefined): TrustedResourceKeys {
  if (!value?.trim()) throw new Error('AP_RESOURCE_TRUST_UNAVAILABLE');
  try {
    const parsed: unknown = JSON.parse(value);
    if (!isRecord(parsed)) throw new Error('invalid trust map');
    const keys = new Map<string, Uint8Array>();
    for (const [keyId, encodedKey] of Object.entries(parsed)) {
      if (
        !/^[\w.-]{1,128}$/.test(keyId) ||
        typeof encodedKey !== 'string' ||
        !/^[0-9a-fA-F]{64}$/.test(encodedKey)
      ) {
        throw new Error('invalid public key');
      }
      keys.set(keyId, hexToBytes(encodedKey));
    }
    if (!keys.size) throw new Error('empty trust map');
    return keys;
  } catch {
    throw new Error('AP_RESOURCE_TRUST_UNAVAILABLE');
  }
}

/** Paquete único para todas las sedes (decisión R-1). */
export const ALL_SITES = '*';
export const appliesToSite = (packageSiteId: string, siteId: string): boolean =>
  packageSiteId === ALL_SITES || packageSiteId === siteId;

/**
 * Verifica un paquete publicado de reglas. La huella SHA-256 del contenido se exige siempre; la firma
 * JWS solo con llaves de confianza (`trustedKeys`, política `signed`). La app ejecuta el paquete
 * descargado si su compatibilidad incluye la versión del evaluador instalado.
 */
export async function verifyRuleSetPackage(
  value: unknown,
  reference: RuleSetReference,
  siteId: string,
  trustedKeys: TrustedResourceKeys | null,
  evaluatorVersion: string,
  appVersion: string,
  now = Date.now(),
): Promise<VerifiedRuleSet> {
  if (!isRuleSetPackageCandidate(value)) throw new Error('AP_RULES_INVALID');
  const pack = value;
  const signature = pack.signature;
  const compatibility = pack.evaluatorCompatibility;
  if (
    (trustedKeys !== null &&
      (signature === undefined ||
        signature.profile !== 'jcs-jws' ||
        !isNonBlank(signature.keyId) ||
        !isNonBlank(signature.compactJws))) ||
    pack.digest.algorithm !== 'sha-256' ||
    !/^[a-fA-F0-9]{64}$/.test(pack.digest.value)
  ) {
    throw new Error('AP_RULES_INVALID');
  }
  if (
    !appliesToSite(pack.siteId, siteId) ||
    pack.siteId !== reference.siteId ||
    pack.ruleSetId !== reference.ruleSetId ||
    pack.version !== reference.version ||
    pack.validFrom !== reference.validFrom ||
    pack.validUntil !== reference.validUntil ||
    compatibility.engineId !== reference.evaluatorCompatibility.engineId ||
    compatibility.minimumVersion !== reference.evaluatorCompatibility.minimumVersion ||
    compatibility.maximumVersion !== reference.evaluatorCompatibility.maximumVersion ||
    !Number.isFinite(Date.parse(pack.publishedAt))
  ) {
    throw new Error('AP_RULES_INVALID');
  }
  if (!isValidWindow(pack.validFrom, pack.validUntil, now)) {
    throw new Error('AP_RESOURCE_OUTSIDE_VALIDITY');
  }

  assertMinimumVersion(pack.minimumAppVersion, appVersion);
  assertEngineCompatibility(compatibility, evaluatorVersion);
  if (!/^AP-base-\d+\.\d+\.\d+$/.test(String(pack.payload.version))) {
    throw new Error('AP_RULES_INVALID');
  }
  if (pack.payload.parametros !== undefined) parseClinicalParameters(pack.payload.parametros);

  if (trustedKeys !== null && signature !== undefined) {
    await verifyJws(signature, withoutSignature(pack), trustedKeys);
  }
  const payloadDigest = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    canonicalJson(pack.payload),
    { encoding: CryptoEncoding.HEX },
  );
  if (payloadDigest.toLowerCase() !== pack.digest.value.toLowerCase()) {
    throw new Error('AP_RESOURCE_INTEGRITY_INVALID');
  }

  return {
    ruleSetId: pack.ruleSetId,
    version: pack.version,
    siteId: pack.siteId,
    validFrom: pack.validFrom,
    validUntil: pack.validUntil,
    payload: pack.payload,
  };
}

export async function verifyContentBundle(
  value: unknown,
  siteId: string,
  trustedKeys: TrustedResourceKeys,
  appVersion: string,
  now = Date.now(),
  requireSignature = true,
): Promise<VerifiedContentBundle> {
  if (!isContentBundleCandidate(value, requireSignature)) throw new Error('AP_CONTENTS_INVALID');
  const bundle = value;
  const signature = bundle.signature;
  if (
    (requireSignature &&
      (!signature ||
        signature.profile !== 'jcs-ed25519' ||
        !isNonBlank(signature.keyId) ||
        !isNonBlank(signature.value))) ||
    bundle.digest.algorithm !== 'sha-256' ||
    !/^[a-fA-F0-9]{64}$/.test(bundle.digest.value)
  ) {
    throw new Error('AP_CONTENTS_INVALID');
  }
  if (
    bundle.siteId !== siteId ||
    typeof bundle.validFrom !== 'string' ||
    typeof bundle.validUntil !== 'string' ||
    !isValidWindow(bundle.validFrom, bundle.validUntil, now) ||
    !Number.isFinite(Date.parse(bundle.publishedAt))
  ) {
    if (bundle.siteId !== siteId || !Number.isFinite(Date.parse(bundle.publishedAt))) {
      throw new Error('AP_CONTENTS_INVALID');
    }
    throw new Error('AP_RESOURCE_OUTSIDE_VALIDITY');
  }
  assertMinimumVersion(bundle.minimumAppVersion, appVersion);

  const seenItems = new Set<string>();
  for (const item of bundle.items) {
    if (
      !isRecord(item) ||
      !isNonBlank(item.contentId) ||
      !isNonBlank(item.version) ||
      !isNonBlank(item.mediaType) ||
      !isRecord(item.digest) ||
      item.digest.algorithm !== 'sha-256' ||
      typeof item.digest.value !== 'string' ||
      !/^[a-fA-F0-9]{64}$/.test(item.digest.value)
    ) {
      throw new Error('AP_CONTENTS_INVALID');
    }
    const itemKey = JSON.stringify([item.contentId, item.version]);
    if (seenItems.has(itemKey)) throw new Error('AP_CONTENTS_INVALID');
    seenItems.add(itemKey);
  }

  const manifest = withoutSignature(bundle);
  if (requireSignature) await verifyDetachedSignature(signature!, manifest, trustedKeys);
  const itemDigest = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    canonicalJson(bundle.items),
    { encoding: CryptoEncoding.HEX },
  );
  if (itemDigest.toLowerCase() !== bundle.digest.value.toLowerCase()) {
    throw new Error('AP_RESOURCE_INTEGRITY_INVALID');
  }

  return {
    bundleId: bundle.bundleId,
    version: bundle.version,
    siteId: bundle.siteId,
    validFrom: bundle.validFrom,
    validUntil: bundle.validUntil,
    items: bundle.items as VerifiedContentBundle['items'],
  };
}

export async function verifyContentArtifact(value: unknown, expectedDigest: string): Promise<void> {
  const bytes = toBytes(value);
  if (bytes.byteLength > 16 * 1024 * 1024) throw new Error('AP_CONTENTS_INVALID');
  const digestInput = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(digestInput).set(bytes);
  const digestBuffer = await digest(CryptoDigestAlgorithm.SHA256, digestInput);
  if (bytesToHex(new Uint8Array(digestBuffer)).toLowerCase() !== expectedDigest.toLowerCase()) {
    throw new Error('AP_RESOURCE_INTEGRITY_INVALID');
  }
}

function isValidWindow(validFrom: string, validUntil: string, now: number): boolean {
  const start = Date.parse(validFrom);
  const end = Date.parse(validUntil);
  return Number.isFinite(start) && Number.isFinite(end) && start < end && now >= start && now < end;
}

/**
 * HU-34 con política `pending` (decisión FD Q1B, riesgo aceptado): el paquete vigente se
 * verifica por identidad y huella SHA-256 del contenido, sin firma institucional, y solo se
 * toma su sección `parametros`. Devuelve null si el paquete no la trae.
 */
export async function extractPublishedParameters(
  value: unknown,
  reference: RuleSetReference,
  siteId: string,
): Promise<PublishedParameters | null> {
  // Con `pending` el paquete puede publicarse sin firma: la firma no se exige ni se verifica.
  const candidate = isRecord(value) ? { signature: UNSIGNED, ...value } : value;
  if (!isRuleSetPackageCandidate(candidate)) throw new Error('AP_RULES_INVALID');
  const pack = candidate;
  if (
    pack.siteId !== siteId ||
    pack.ruleSetId !== reference.ruleSetId ||
    pack.version !== reference.version ||
    pack.digest.algorithm !== 'sha-256' ||
    !/^[a-fA-F0-9]{64}$/.test(pack.digest.value)
  )
    throw new Error('AP_RULES_INVALID');
  const payloadDigest = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    canonicalJson(pack.payload),
    { encoding: CryptoEncoding.HEX },
  );
  if (payloadDigest.toLowerCase() !== pack.digest.value.toLowerCase())
    throw new Error('AP_RESOURCE_INTEGRITY_INVALID');
  return publishedParameters(pack.payload.parametros);
}

const UNSIGNED = { profile: 'none', keyId: '', compactJws: '' };

export interface PublishedParameters {
  readonly parsed: ClinicalParameters;
  /** Sección `parametros` tal como se publicó, para la copia local. */
  readonly source: Record<string, unknown>;
}

export function publishedParameters(source: unknown): PublishedParameters | null {
  if (source === undefined) return null;
  const parsed = parseClinicalParameters(source);
  return { parsed, source: source as Record<string, unknown> };
}

function withoutSignature(value: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'signature'));
}

function isRuleSetPackageCandidate(value: unknown): value is RuleSetPackageCandidate {
  return (
    isRecord(value) &&
    value.schemaVersion === '1.0' &&
    value.resourceType === 'clinical-rule-set' &&
    isNonBlank(value.ruleSetId) &&
    isNonBlank(value.version) &&
    isNonBlank(value.siteId) &&
    isNonBlank(value.publishedAt) &&
    isNonBlank(value.validFrom) &&
    isNonBlank(value.validUntil) &&
    isNonBlank(value.minimumAppVersion) &&
    isRecord(value.evaluatorCompatibility) &&
    isNonBlank(value.evaluatorCompatibility.engineId) &&
    isNonBlank(value.evaluatorCompatibility.minimumVersion) &&
    isNonBlank(value.evaluatorCompatibility.maximumVersion) &&
    isRecord(value.digest) &&
    typeof value.digest.algorithm === 'string' &&
    typeof value.digest.value === 'string' &&
    (value.signature === undefined ||
      (isRecord(value.signature) &&
        typeof value.signature.profile === 'string' &&
        typeof value.signature.keyId === 'string' &&
        typeof value.signature.compactJws === 'string')) &&
    isRecord(value.payload)
  );
}

function isContentBundleCandidate(
  value: unknown,
  requireSignature: boolean,
): value is ContentBundleCandidate {
  return (
    isRecord(value) &&
    value.schemaVersion === '1.0' &&
    isNonBlank(value.bundleId) &&
    isNonBlank(value.version) &&
    isNonBlank(value.siteId) &&
    isNonBlank(value.publishedAt) &&
    isNonBlank(value.validFrom) &&
    isNonBlank(value.validUntil) &&
    isNonBlank(value.minimumAppVersion) &&
    Array.isArray(value.items) &&
    value.items.every(
      (item) =>
        isRecord(item) &&
        isNonBlank(item.contentId) &&
        isNonBlank(item.version) &&
        isNonBlank(item.mediaType) &&
        isRecord(item.digest) &&
        typeof item.digest.algorithm === 'string' &&
        typeof item.digest.value === 'string',
    ) &&
    isRecord(value.digest) &&
    typeof value.digest.algorithm === 'string' &&
    typeof value.digest.value === 'string' &&
    (!requireSignature ||
      (isRecord(value.signature) &&
        typeof value.signature.profile === 'string' &&
        typeof value.signature.keyId === 'string' &&
        typeof value.signature.value === 'string'))
  );
}

function assertMinimumVersion(minimum: string, current: string) {
  if (compareVersions(minimum, current) > 0) {
    throw new Error('AP_RESOURCE_VERSION_INCOMPATIBLE');
  }
}

function assertEngineCompatibility(compatibility: Record<string, unknown>, engineVersion: string) {
  const version = parseEngineVersion(engineVersion);
  if (
    compatibility.engineId !== 'motor_reglas_ap' ||
    typeof compatibility.minimumVersion !== 'string' ||
    typeof compatibility.maximumVersion !== 'string'
  ) {
    throw new Error('AP_RESOURCE_VERSION_INCOMPATIBLE');
  }
  const minimum = compatibility.minimumVersion;
  const maximum = compatibility.maximumVersion;
  if (
    compareVersions(minimum, maximum) > 0 ||
    compareVersions(version, minimum) < 0 ||
    compareVersions(version, maximum) > 0
  ) {
    throw new Error('AP_RESOURCE_VERSION_INCOMPATIBLE');
  }
}

function parseEngineVersion(version: string): string {
  const match = /^(?:AP-base-)?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/.exec(version);
  if (!match) throw new Error('AP_RESOURCE_VERSION_INCOMPATIBLE');
  return match[1]!;
}

function compareVersions(left: string, right: string): number {
  const pattern = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;
  const leftMatch = pattern.exec(left);
  const rightMatch = pattern.exec(right);
  if (!leftMatch || !rightMatch) throw new Error('AP_RESOURCE_VERSION_INCOMPATIBLE');
  for (let index = 1; index <= 3; index += 1) {
    const difference = Number(leftMatch[index]) - Number(rightMatch[index]);
    if (difference) return Math.sign(difference);
  }
  const leftPre = leftMatch[4];
  const rightPre = rightMatch[4];
  if (leftPre === rightPre) return 0;
  if (leftPre === undefined) return 1;
  if (rightPre === undefined) return -1;
  return leftPre < rightPre ? -1 : 1;
}

async function verifyJws(
  signature: Record<string, unknown>,
  manifest: Record<string, unknown>,
  trustedKeys: TrustedResourceKeys,
) {
  if (
    signature.profile !== 'jcs-jws' ||
    typeof signature.keyId !== 'string' ||
    typeof signature.compactJws !== 'string'
  ) {
    throw new Error('AP_RESOURCE_SIGNATURE_INVALID');
  }
  const [protectedPart, payloadPart, proofPart, ...extra] = signature.compactJws.split('.');
  if (
    !protectedPart ||
    !payloadPart ||
    !proofPart ||
    extra.length ||
    !/^[A-Za-z0-9_-]+$/.test(protectedPart) ||
    !/^[A-Za-z0-9_-]+$/.test(payloadPart)
  ) {
    throw new Error('AP_RESOURCE_SIGNATURE_INVALID');
  }
  let header: unknown;
  let proof: Uint8Array;
  try {
    header = JSON.parse(String.fromCharCode(...decodeBase64(protectedPart, true)));
    proof = decodeBase64(proofPart, true);
  } catch {
    throw new Error('AP_RESOURCE_SIGNATURE_INVALID');
  }
  if (
    !isRecord(header) ||
    header.alg !== 'EdDSA' ||
    header.kid !== signature.keyId ||
    (header.typ !== undefined && typeof header.typ !== 'string') ||
    Object.keys(header).some((key) => !['alg', 'kid', 'typ'].includes(key)) ||
    proof.length !== 64 ||
    payloadPart !== encodeBase64(utf8ToBytes(canonicalJson(manifest)), true)
  ) {
    throw new Error('AP_RESOURCE_SIGNATURE_INVALID');
  }
  const publicKey = trustedKeys.get(signature.keyId);
  if (!publicKey) throw new Error('AP_RESOURCE_TRUST_UNAVAILABLE');
  let isValid = false;
  try {
    isValid = ed25519.verify(proof, utf8ToBytes(`${protectedPart}.${payloadPart}`), publicKey, {
      zip215: false,
    });
  } catch {
    isValid = false;
  }
  if (!isValid) throw new Error('AP_RESOURCE_SIGNATURE_INVALID');
}

async function verifyDetachedSignature(
  signature: Record<string, unknown>,
  manifest: Record<string, unknown>,
  trustedKeys: TrustedResourceKeys,
) {
  if (
    signature.profile !== 'jcs-ed25519' ||
    typeof signature.keyId !== 'string' ||
    typeof signature.value !== 'string'
  ) {
    throw new Error('AP_RESOURCE_SIGNATURE_INVALID');
  }
  let proof: Uint8Array;
  try {
    proof = decodeBase64(signature.value, false);
  } catch {
    throw new Error('AP_RESOURCE_SIGNATURE_INVALID');
  }
  if (proof.length !== 64) throw new Error('AP_RESOURCE_SIGNATURE_INVALID');
  const publicKey = trustedKeys.get(signature.keyId);
  if (!publicKey) throw new Error('AP_RESOURCE_TRUST_UNAVAILABLE');
  let isValid = false;
  try {
    isValid = ed25519.verify(proof, utf8ToBytes(canonicalJson(manifest)), publicKey, {
      zip215: false,
    });
  } catch {
    isValid = false;
  }
  if (!isValid) throw new Error('AP_RESOURCE_SIGNATURE_INVALID');
}

function hexToBytes(value: string): Uint8Array {
  return Uint8Array.from(value.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16));
}

function decodeBase64(value: string, urlSafe: boolean): Uint8Array {
  let input = urlSafe ? value.replace(/-/g, '+').replace(/_/g, '/') : value;
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(input) || input.length % 4 === 1) {
    throw new Error('invalid base64');
  }
  const firstPadding = input.indexOf('=');
  if (firstPadding >= 0 && (input.length % 4 !== 0 || firstPadding < input.length - 2)) {
    throw new Error('invalid base64 padding');
  }
  input = input.replace(/=+$/, '');
  if (input.length % 4 === 1) throw new Error('invalid base64 length');
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const output = new Uint8Array(Math.floor((input.length * 6) / 8));
  let accumulator = 0;
  let bits = 0;
  let offset = 0;
  for (const character of input) {
    const index = alphabet.indexOf(character);
    if (index < 0) throw new Error('invalid base64 character');
    accumulator = (accumulator << 6) | index;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output[offset++] = (accumulator >> bits) & 0xff;
      accumulator &= (1 << bits) - 1;
    }
  }
  if (bits > 0 && accumulator !== 0) throw new Error('invalid base64 trailing bits');
  return output.subarray(0, offset);
}

function encodeBase64(value: Uint8Array, urlSafe: boolean): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let result = '';
  for (let index = 0; index < value.length; index += 3) {
    const first = value[index]!;
    const second = value[index + 1];
    const third = value[index + 2];
    result += alphabet[first >> 2];
    result += alphabet[((first & 3) << 4) | ((second ?? 0) >> 4)];
    result += second === undefined ? '=' : alphabet[((second & 15) << 2) | ((third ?? 0) >> 6)];
    result += third === undefined ? '=' : alphabet[third & 63];
  }
  if (!urlSafe) return result;
  return result.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function toBytes(value: unknown): Uint8Array {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  throw new Error('AP_CONTENTS_INVALID');
}
