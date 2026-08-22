'use client';

import { useEffect, useState } from 'react';
import { THEME_KEY, type Theme } from '../../lib/theme';

/**
 * Light, dark, or whatever the machine says.
 *
 * A THREE-WAY CONTROL, rendered as three small buttons rather than a switch.
 * A switch has to invent an answer for "which one is system", and the honest
 * answer is that system is a third thing. Three targets also removes the guess
 * about what a single icon will do when pressed.
 *
 * NOTHING RENDERS UNTIL MOUNT. The server has no way to know what is in
 * localStorage, so any state shown during hydration is a guess that will be
 * wrong for somebody and will mark the wrong option as selected. The buttons
 * hold their space and appear once the answer is known.
 */
const OPTIONS: { id: Theme; label: string; glyph: string }[] = [
  { id: 'light', label: 'Light', glyph: '☀' },
  { id: 'dark', label: 'Dark', glyph: '☾' },
  { id: 'system', label: 'System', glyph: '◐' },
];

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(THEME_KEY);
    } catch {
      // Private mode. The system default is the right answer here.
    }
    setTheme(stored === 'light' || stored === 'dark' ? stored : 'system');
  }, []);

  function choose(next: Theme) {
    setTheme(next);
    const root = document.documentElement;
    if (next === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', next);

    // The <meta> pair in the layout is media-based and cannot see data-theme,
    // so an explicit choice has to move the browser chrome itself. Read from
    // the resolved token rather than a second copy of the hex, which would be
    // one more place for the two to drift apart.
    const paper = getComputedStyle(root).getPropertyValue('--paper').trim();
    for (const m of document.querySelectorAll('meta[name="theme-color"]')) {
      m.setAttribute('content', paper);
    }
    try {
      if (next === 'system') window.localStorage.removeItem(THEME_KEY);
      else window.localStorage.setItem(THEME_KEY, next);
    } catch {
      // The choice still applies to this page; it just will not be remembered.
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label="Colour theme"
      className="flex shrink-0 items-center gap-0.5 rounded-sm border border-rule
                 bg-paper-well p-0.5"
    >
      {OPTIONS.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={theme === o.id}
          aria-label={o.label}
          title={o.label}
          onClick={() => choose(o.id)}
          className={`h-6 w-6 rounded-sm text-xs leading-none transition-colors ${
            theme === o.id
              ? 'bg-paper-raised text-ink shadow-[inset_0_0_0_1px_rgb(var(--rule-rgb))]'
              : 'text-ink-mute hover:text-ink-soft'
          }`}
        >
          <span aria-hidden>{o.glyph}</span>
        </button>
      ))}
    </div>
  );
}
