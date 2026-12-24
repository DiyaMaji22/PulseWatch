import { describe, expect, it } from '@jest/globals';
import { decryptSecret, encryptSecret } from '../src/services/crypto.service.js';

describe('secret encryption', () => {
  it('encrypts and decrypts an alert secret without storing plaintext', () => {
    const encrypted = encryptSecret('a-secret-webhook-token');
    expect(encrypted).not.toContain('a-secret-webhook-token');
    expect(decryptSecret(encrypted)).toBe('a-secret-webhook-token');
  });
  it('returns null for an empty secret', () => {
    expect(encryptSecret('')).toBeNull();
    expect(decryptSecret(null)).toBeNull();
  });
});
