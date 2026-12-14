import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { env } from '../config/env.js';

/**
 * AES-256-GCM encryption for payout destinations at rest. The key derives
 * from PAYOUT_ENCRYPTION_SECRET (its own secret, required in production) so
 * rotating ACCESS_TOKEN_SECRET never orphans stored destinations. Migration
 * note: existing ciphertexts were produced with the access secret — set
 * PAYOUT_ENCRYPTION_SECRET to that same value on first deploy, then it can
 * be rotated independently (re-encrypting rows) whenever needed.
 */
const SALT = 'lynqq-payout-destinations-v1';

function key(): Buffer {
  const secret =
    env.PAYOUT_ENCRYPTION_SECRET || env.ACCESS_TOKEN_SECRET || 'lynqq-development-secret-change-me';
  return scryptSync(secret, SALT, 32);
}

export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString('hex'), tag.toString('hex'), encrypted.toString('hex')].join(':');
}

export function decryptSecret(payload: string | null | undefined): string | null {
  if (!payload) return null;
  try {
    const [ivHex, tagHex, dataHex] = payload.split(':');
    if (!ivHex || !tagHex || !dataHex) return null;
    const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return null;
  }
}
