import crypto from 'node:crypto';
import { env } from '../config/env.js';

const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function encryptionKey(): Buffer {
  const raw = env.ALERT_ENCRYPTION_KEY;
  // Hash the configured secret into a fixed-length AES-256 key; no key material is persisted.
  return crypto.createHash('sha256').update(raw).digest();
}

export function encryptSecret(value: string | null | undefined): string | null {
  if (!value) return null;
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  return `${iv.toString('base64')}.${cipher.getAuthTag().toString('base64')}.${encrypted.toString('base64')}`;
}

export function decryptSecret(payload: string | null | undefined): string | null {
  if (!payload) return null;
  const parts = payload.split('.');
  if (parts.length !== 3 || parts.some((part) => !part)) {
    throw new Error('Malformed encrypted payload');
  }
  const [ivPart, tagPart, encryptedPart] = parts;
  const iv = Buffer.from(ivPart, 'base64');
  const authTag = Buffer.from(tagPart, 'base64');
  if (iv.length !== IV_LENGTH || authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error('Invalid encryption metadata length');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), iv, {
    authTagLength: AUTH_TAG_LENGTH
  });
  decipher.setAuthTag(authTag);
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedPart, 'base64')),
    decipher.final()
  ]).toString('utf8');
}
