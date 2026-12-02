/**
 * Tests for the PIN hasher: it only uses the standard primitives of
 * expo-crypto (random bytes and SHA-256 over salt + PIN, in hexadecimal).
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import * as Crypto from 'expo-crypto';

import { cryptoPinHasher } from '../../../../src/features/authentication/infrastructure/crypto-pin-hasher';

jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { HEX: 'hex' },
  getRandomBytesAsync: jest.fn(async (count: number) =>
    Uint8Array.from({ length: count }, (_, index) => index * 17),
  ),
  digestStringAsync: jest.fn(async () => 'digest-hex'),
}));

describe('cryptoPinHasher', () => {
  it('creates a 16-byte random salt encoded as 32 hex characters', async () => {
    const salt = await cryptoPinHasher.createSalt();
    expect(Crypto.getRandomBytesAsync).toHaveBeenCalledWith(16);
    expect(salt).toBe(
      Array.from({ length: 16 }, (_, index) => (index * 17).toString(16).padStart(2, '0')).join(''),
    );
    expect(salt).toHaveLength(32);
  });

  it('hashes salt followed by PIN with SHA-256 in hexadecimal', async () => {
    expect(await cryptoPinHasher.hash('4831', 'abcd')).toBe('digest-hex');
    expect(Crypto.digestStringAsync).toHaveBeenCalledWith('SHA-256', 'abcd4831', {
      encoding: 'hex',
    });
  });
});
