/**
 * Device protection profile for sync operations.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import {
  AESEncryptionKey,
  AESKeySize,
  aesEncryptAsync,
  CryptoDigestAlgorithm,
  digestStringAsync,
} from 'expo-crypto';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import { secureStorage } from '../../../core/storage/secure-storage';
import { encodeOperation, type ProtectedPart } from './operation-envelope';
import type { VisitOperation } from '../domain/sync-contract';

export type SyncProtectionProfile = 'plain' | 'device' | 'off';

/**
 * Perfil de envío, igual para local, dev, qas y prd.
 * - `plain` (por defecto): el sobre viaja como JSON legible por Atenciones, que lo guarda en las
 *   tablas `mat_*` de BD_CONTROL_PRENATAL. Fuera de local solo viaja por HTTPS. Decisión del
 *   2026-12-17 («por ahora sin cifrado»), hasta que D-02 defina el cifrado de aplicación.
 * - `device`: cifra cada parte con AES-256-GCM y una llave que solo conserva el SecureStore del
 *   celular; el servidor no puede leerla (se conserva para pruebas).
 * - `off`: retiene la cola local sin enviar.
 */
export function getSyncProtectionProfile(): SyncProtectionProfile {
  const configured = process.env.EXPO_PUBLIC_AP_SYNC_PROTECTION;
  if (configured === undefined || configured === '' || configured === 'plain') return 'plain';
  if (configured === 'device') return 'device';
  if (configured === 'off') return 'off';
  throw new Error('AP_SYNC_PROTECTION_INVALID');
}

export const PLAIN_SYNC_PROFILE = 'plain-json-v1';

function utf8ToBase64(text: string) {
  const bytes = utf8ToBytes(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

/** Sobre legible por el servidor: cada parte es JSON en base64, sin cifrado de aplicación. */
export function protectPlainOperation(operation: VisitOperation, subject: string) {
  return encodeOperation(operation, subject, async (value): Promise<ProtectedPart> => ({
    profile: PLAIN_SYNC_PROFILE,
    mediaType: 'application/json',
    encoding: 'base64',
    keyId: null,
    value: utf8ToBase64(JSON.stringify(value)),
  }));
}

export const DEVICE_SYNC_PROFILE = 'aes-256-gcm-device-v1';

// El nombre conserva el prefijo del ensayo Docker para no perder llaves ya creadas.
async function loadDeviceKey(subject: string) {
  const scope = await digestStringAsync(CryptoDigestAlgorithm.SHA256, subject);
  const name = 'fvl.ap.docker.sync.' + scope;
  const existing = await secureStorage.getItem(name);
  if (existing) return AESEncryptionKey.import(existing, 'hex');
  const key = await AESEncryptionKey.generate(AESKeySize.AES256);
  await secureStorage.setItem(name, await key.encoded('hex'));
  return key;
}

export async function protectDeviceOperation(operation: VisitOperation, subject: string) {
  const key = await loadDeviceKey(subject);
  const keyId = await digestStringAsync(CryptoDigestAlgorithm.SHA256, await key.encoded('hex'));
  return encodeOperation(operation, subject, async (value): Promise<ProtectedPart> => {
    const sealed = await aesEncryptAsync(utf8ToBytes(JSON.stringify(value)), key);
    const parts = [
      await sealed.iv(),
      await sealed.tag(),
      await sealed.ciphertext({ includeTag: false }),
    ];
    let binary = '';
    for (const part of parts) {
      for (let i = 0; i < part.length; i += 8192)
        binary += String.fromCharCode(...part.subarray(i, i + 8192));
    }
    return {
      profile: DEVICE_SYNC_PROFILE,
      mediaType: 'application/octet-stream',
      encoding: 'base64',
      keyId,
      value: btoa(binary),
    };
  });
}
