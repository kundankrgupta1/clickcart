import type { Config } from 'tailwindcss';

// Colours resolve to CSS variables defined in src/app/theme.css, so <html class="dark"> re-themes everything.
const v = (name: string) => `rgb(var(--c-${name}) / <alpha-value>)`;
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const scale = (family: string) => Object.fromEntries(SHADES.map((s) => [s, v(`${family}-${s}`)]));

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          primary: v('brand-primary'),
          hover: v('brand-hover'),
          ink: v('brand-ink'),
          muted: v('brand-muted'),
          surface: v('brand-surface'),
          subtle: v('brand-subtle'),
          border: v('brand-border'),
          trust: v('brand-trust'),
        },
        slate: scale('slate'),
        red: scale('red'),
        amber: scale('amber'),
        emerald: scale('emerald'),
        blue: scale('blue'),
      },
      // Cards use bg-white; it becomes the dark surface in dark mode (text-white stays white).
      backgroundColor: {
        white: v('brand-surface'),
      },
      fontFamily: {
        sans: ['var(--font-plus-jakarta)', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
