import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

/**
 * FR-LOG-001: courier credentials are encrypted at rest with AES-256-GCM. The key comes from
 * LOGISTICS_CREDENTIALS_KEY (32 bytes, base64 or 64 hex characters) and never from the database.
 * Without a key, credentials cannot be saved at all (they are never stored in plain text).
 */
export function credentialsKey(raw: string | undefined): Buffer | null {
  const v = raw?.trim();
  if (!v) return null;
  const key = /^[0-9a-f]{64}$/i.test(v) ? Buffer.from(v, 'hex') : Buffer.from(v, 'base64');
  return key.length === 32 ? key : null;
}

export function encryptCredentials(values: Record<string, string>, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(values), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString('base64')).join('.');
}

export function decryptCredentials(stored: string, key: Buffer): Record<string, string> {
  const [iv, tag, body] = stored.split('.').map((p) => Buffer.from(p, 'base64'));
  if (!iv || !tag || !body) throw new Error('Stored credentials are malformed');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8'));
}

/** "••••3f9a" for secrets, the value itself for non-secret fields such as a user name. */
export function maskCredential(value: string, secret: boolean): string {
  if (!secret) return value;
  return value.length <= 4 ? '••••' : `••••${value.slice(-4)}`;
}
