/**
 * Pure rules for identities entered at onboarding and in profiles (FR-BIZ-002, FR-AUTH-001).
 */

/** Same rule as staff accounts (8-72 characters, a letter and a digit). */
export const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;
export const PASSWORD_MESSAGE = 'Password must be 8-72 characters with at least one letter and one number';

/** An Indian mobile as +91XXXXXXXXXX, or null if it is not one. Accepts spaces, dashes, 0 or 91/+91. */
export function normalizeIndianMobile(raw: string | null | undefined): string | null {
  const digits = String(raw ?? '').replace(/\D/g, '');
  const m = /^(?:91|0)?([6-9]\d{9})$/.exec(digits);
  return m ? `+91${m[1]}` : null;
}

export const USERNAME_RULE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
export const USERNAME_MESSAGE = 'Username must be 3-40 lower-case letters, digits or hyphens, starting and ending with a letter or digit';

/** Names that would be confusing or clash with routes and system mail boxes. */
export const RESERVED_USERNAMES = new Set([
  'admin', 'administrator', 'api', 'app', 'www', 'root', 'support', 'help', 'login', 'logout', 'onboarding',
  'setup', 'register', 'clickcart', 'wms', 'store', 'shop', 'system', 'null', 'undefined', 'mail', 'email',
  'billing', 'security', 'staff', 'owner', 'test', 'demo',
]);

/** "Khushbu Enterprises" → "khushbu-enterprises" (accents dropped, 40 characters at most). */
export function usernameBase(name: string): string {
  const slug = String(name ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  if (slug.length >= 3) return slug;
  return slug ? `${slug}-store` : 'my-store';
}

export function usernameProblem(u: string): string | null {
  if (!USERNAME_RULE.test(u)) return USERNAME_MESSAGE;
  if (RESERVED_USERNAMES.has(u)) return `"${u}" is reserved. Choose another username`;
  return null;
}

/**
 * The first free username for a business name: the base, then base-2, base-3 ... (kept within
 * 40 characters). `isTaken` says whether one is already used.
 */
export async function suggestUsername(name: string, isTaken: (u: string) => Promise<boolean>): Promise<string> {
  const base = usernameBase(name);
  for (let n = 1; n < 1000; n++) {
    const suffix = n === 1 ? '' : `-${n}`;
    const candidate = `${base.slice(0, 40 - suffix.length).replace(/-+$/g, '')}${suffix}`;
    if (!usernameProblem(candidate) && !(await isTaken(candidate))) return candidate;
  }
  throw new Error('No free username found');
}

export function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw) && raw.length <= 255;
}
