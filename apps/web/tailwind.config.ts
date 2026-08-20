import type { Config } from 'tailwindcss';

/** rgb(var(--x) / <alpha-value>) is what makes `bg-good/70` produce real colour. */
const c = (name: string) => `rgb(var(--${name}-rgb) / <alpha-value>)`;

export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: {
          DEFAULT: c('paper'),
          raised: c('paper-raised'),
          sunk: c('paper-sunk'),
        },
        ink: {
          DEFAULT: c('ink'),
          soft: c('ink-soft'),
          faint: c('ink-faint'),
        },
        rule: c('rule'),
        signal: { DEFAULT: c('signal'), soft: c('signal-soft') },
        caution: { DEFAULT: c('caution'), soft: c('caution-soft') },
        good: { DEFAULT: c('good'), soft: c('good-soft') },
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        lift: 'var(--shadow-lift)',
      },
      maxWidth: { measure: '68ch' },
    },
  },
} satisfies Config;
