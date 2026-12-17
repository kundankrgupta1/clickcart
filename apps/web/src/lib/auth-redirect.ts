const LAST_ROUTE_KEY = 'clickcart_last_route';

/**
 * Validates that a redirect target is an internal storefront path (preventing open redirects
 * and login-loop self-redirects).
 */
export function isSafeRelativeRedirect(raw: string | null | undefined): raw is string {
  if (!raw) return false;
  return raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/auth/login');
}

/**
 * Returns the active browser pathname + query string.
 */
export function getCurrentRelativeUrl(): string {
  if (typeof window === 'undefined') return '/';
  return `${window.location.pathname}${window.location.search}`;
}

/**
 * Stores the current non-auth storefront route so SPA navigations to `/auth/login`
 * always remember where the customer came from.
 */
export function rememberCurrentRoute(): void {
  if (typeof window === 'undefined') return;
  const current = getCurrentRelativeUrl();
  if (isSafeRelativeRedirect(current)) {
    try {
      window.sessionStorage.setItem(LAST_ROUTE_KEY, current);
    } catch {
      // Ignore storage restrictions
    }
  }
}

/**
 * Builds `/auth/login?redirect=...` from the given path (or current location).
 */
export function buildLoginHref(path?: string): string {
  const target = path ?? getCurrentRelativeUrl();
  return isSafeRelativeRedirect(target)
    ? `/auth/login?redirect=${encodeURIComponent(target)}`
    : '/auth/login';
}

/**
 * Resolves where to send the customer right after signing in or registering:
 * 1. Explicit `?redirect=...` query param
 * 2. Last visited non-auth SPA route in sessionStorage
 * 3. Same-origin `document.referrer` path
 * 4. Home page (`'/'`)
 */
export function resolvePostLoginRedirect(clearStored = false): string {
  if (typeof window === 'undefined') return '/';

  const rawParam = new URLSearchParams(window.location.search).get('redirect');
  if (isSafeRelativeRedirect(rawParam)) {
    if (clearStored) {
      try {
        window.sessionStorage.removeItem(LAST_ROUTE_KEY);
      } catch {
        // ignore
      }
    }
    return rawParam;
  }

  try {
    const stored = window.sessionStorage.getItem(LAST_ROUTE_KEY);
    if (isSafeRelativeRedirect(stored)) {
      if (clearStored) {
        window.sessionStorage.removeItem(LAST_ROUTE_KEY);
      }
      return stored;
    }
  } catch {
    // ignore
  }

  if (document.referrer) {
    try {
      const refUrl = new URL(document.referrer);
      if (refUrl.origin === window.location.origin) {
        const refPath = `${refUrl.pathname}${refUrl.search}`;
        if (isSafeRelativeRedirect(refPath)) {
          return refPath;
        }
      }
    } catch {
      // Ignore malformed referrer
    }
  }

  return '/';
}
