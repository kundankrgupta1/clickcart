export type ThemePreference = 'system' | 'light' | 'dark';

export const THEME_STORAGE_KEY = 'clickcart_theme';

/** Runs in <head> before first paint so a dark-theme user never sees a light flash. */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('${THEME_STORAGE_KEY}');var d=t==='dark'||(t!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d)}catch(e){}})();`;
