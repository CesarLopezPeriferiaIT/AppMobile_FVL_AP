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

export type SyncProtectionProfile = 'device' | 'off';

/**
 * Perfil uniforme de protección del envío para local, dev, qas y prd.
 * Mientras D-02 no publique el sobre institucional, `device` cifra cada parte con
 * AES-256-GCM y una llave por cuenta que solo conserva el SecureStore de la instalación.
 * U-04 guarda bytes opacos y TLS protege el transporte fuera de dev.
 * `off` retiene la cola local sin enviar. Cuando D-02 se apruebe, se agrega su perfil
 * aquí y se configura el mismo valor en todos los ambientes.
 */
export function getSyncProtectionProfile(): SyncProtectionProfile {
  const configured = process.env.EXPO_PUBLIC_AP_SYNC_PROTECTION;
  if (configured === undefined || configured === '' || configured === 'device') return 'device';
  if (configured === 'off') return 'off';
  throw new Error('AP_SYNC_PROTECTION_INVALID');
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
