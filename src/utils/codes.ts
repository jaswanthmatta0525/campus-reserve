import type { CodePrefix, FacilityRecord } from '../types';

/**
 * Crockford Base32 alphabet omitting 0, O, 1, I, and L to prevent visual confusion.
 * Length = 29 unambiguous characters.
 */
export const CROCKFORD_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';

const CODE_REGEX = /^(AUD|SPT|LIB|CNS)-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{4}$/;

export function getPrefixForFacility(
  facility: Pick<FacilityRecord, 'id' | 'name' | 'moduleType'>
): CodePrefix {
  if (facility.moduleType === 'AUDITORIUM') {
    return 'AUD';
  }
  if (facility.moduleType === 'COUNSELING') {
    return 'CNS';
  }
  const combined = `${facility.id} ${facility.name}`.toLowerCase();
  if (combined.includes('study') || combined.includes('library')) {
    return 'LIB';
  }
  return 'SPT';
}

function fillRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
    return bytes;
  }
  throw new Error('Cryptographically secure random generator is unavailable in this environment.');
}

/**
 * Generates a non-guessable Crockford Base32 booking reference code using Web Crypto.
 * Rejects biased bytes >= floor(256 / alphabetLen) * alphabetLen.
 */
export function generateReferenceCode(prefix: CodePrefix, randomByteSource?: () => number): string {
  const len = CROCKFORD_ALPHABET.length;
  const maxValid = Math.floor(256 / len) * len;
  let suffix = '';

  if (randomByteSource) {
    let attempts = 0;
    while (suffix.length < 4) {
      if (attempts++ > 128) {
        throw new Error('Unable to produce unbiased random code.');
      }
      const byte = randomByteSource() & 0xff;
      if (byte < maxValid) {
        suffix += CROCKFORD_ALPHABET[byte % len];
      }
    }
    return `${prefix}-${suffix}`;
  }

  while (suffix.length < 4) {
    const buf = fillRandomBytes(8);
    for (let i = 0; i < buf.length && suffix.length < 4; i++) {
      if (buf[i] < maxValid) {
        suffix += CROCKFORD_ALPHABET[buf[i] % len];
      }
    }
  }

  return `${prefix}-${suffix}`;
}

export function normalizeReferenceCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isValidReferenceCodeFormat(code: string): boolean {
  return CODE_REGEX.test(normalizeReferenceCode(code));
}

export function extractReferencePrefix(code: string): CodePrefix | null {
  const normalized = normalizeReferenceCode(code);
  const match = normalized.match(/^(AUD|SPT|LIB|CNS)-/);
  return match ? (match[1] as CodePrefix) : null;
}
