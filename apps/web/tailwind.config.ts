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
          well: c('paper-well'),
        },
        ink: {
          DEFAULT: c('ink'),
          soft: c('ink-soft'),
          faint: c('ink-faint'),
          mute: c('ink-mute'),
        },
        rule: {
          DEFAULT: c('rule'),
          soft: c('rule-soft'),
          strong: c('rule-strong'),
        },
        signal: { DEFAULT: c('signal'), soft: c('signal-soft') },
        caution: { DEFAULT: c('caution'), soft: c('caution-soft') },
        good: { DEFAULT: c('good'), soft: c('good-soft') },
        note: { DEFAULT: c('note'), soft: c('note-soft') },
      },
      fontFamily: {
        sans: ['Roboto', '-apple-system', '"Segoe UI"', 'Helvetica', 'Arial', 'sans-serif'],
        // Everything the city recorded. Every existing `font-mono` in this
        // codebase is already on a date, a count, a BBL or a class letter,
        // which is exactly the text that should be in the machine voice.
        mono: ['"Roboto Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      // Filed paper is cut square. Nothing here is rounder than 4px, so the
      // whole interface reads as printed rather than as an app chrome.
      borderRadius: {
        none: '0', sm: '2px', DEFAULT: '3px', md: '3px',
        lg: '4px', xl: '6px', '2xl': '6px', '3xl': '8px', full: '9999px',
      },
      // Borders-only depth. These stay mapped so no class breaks, but they
      // resolve to nothing: a document does not hover above the desk.
      boxShadow: { card: 'none', lift: 'none' },
      maxWidth: { measure: '68ch' },
    },
  },
} satisfies Config;
