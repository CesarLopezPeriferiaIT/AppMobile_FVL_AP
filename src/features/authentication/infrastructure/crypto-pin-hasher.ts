/**
 * Hashes the PIN with standard primitives from expo-crypto: a random 16-byte
 * salt and SHA-256 over salt + PIN, both in hexadecimal. No custom scheme.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import * as Crypto from 'expo-crypto';

import type { PinHasher } from '../application/ports';

const SALT_BYTES = 16;

const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

export const cryptoPinHasher: PinHasher = {
  createSalt: async () => toHex(await Crypto.getRandomBytesAsync(SALT_BYTES)),
  hash: (pin, salt) =>
    Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}${pin}`, {
      encoding: Crypto.CryptoEncoding.HEX,
    }),
};
