import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Signed, short-lived preview links: the real storefront shows drafts only with a token an
 * admin generated. The secret is the access-token secret with a separate purpose prefix.
 */
const TTL_MS = 30 * 60 * 1000;
const secret = () =>
  `storefront-preview:${process.env.ACCESS_TOKEN_SECRET_KEY || process.env.JWT_SECRET || 'dev-jwt-secret-change-in-prod'}`;
const sign = (payload: string) => createHmac('sha256', secret()).update(payload).digest('base64url');

export function createPreviewToken(kind: 'page' | 'collection', id: string, now = Date.now()): { token: string; expiresAt: Date } {
  const exp = now + TTL_MS;
  const payload = Buffer.from(`${kind}:${id}:${exp}`).toString('base64url');
  return { token: `${payload}.${sign(payload)}`, expiresAt: new Date(exp) };
}

/** True when the token is genuine, unexpired and was issued for this page or collection. */
export function checkPreviewToken(token: string | undefined, kind: 'page' | 'collection', id: string, now = Date.now()): boolean {
  if (!token) return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return false;
  const [k, tokenId, exp] = Buffer.from(payload, 'base64url').toString().split(':');
  return k === kind && tokenId === id && Number(exp) > now;
}
