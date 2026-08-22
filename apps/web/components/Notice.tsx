/**
 * A stamped note in the margin of the record.
 *
 * Actions in this product used to report themselves inconsistently: saving a
 * building changed a button label and said nothing else, copying a link swapped
 * two words for two seconds, and a failed report replaced the page with a red
 * box. Three different vocabularies for the same idea.
 *
 * One component now, four tones, and every one of them announces itself to a
 * screen reader. Errors use `alert` so they interrupt; confirmations use
 * `status` so they wait their turn, because "saved" is not worth cutting off
 * whatever someone is reading.
 */
export type NoticeTone = 'success' | 'error' | 'caution' | 'info';

const TONE: Record<NoticeTone, { edge: string; mark: string; label: string }> = {
  success: { edge: 'border-l-good',    mark: 'text-good',    label: 'Done' },
  error:   { edge: 'border-l-signal',  mark: 'text-signal',  label: 'Problem' },
  caution: { edge: 'border-l-caution', mark: 'text-caution', label: 'Careful' },
  info:    { edge: 'border-l-note',    mark: 'text-note',    label: 'Note' },
};

const GLYPH: Record<NoticeTone, string> = {
  success: '✓', error: '!', caution: '!', info: 'i',
};

export function Notice({
  tone = 'info', title, children, className = '',
}: {
  tone?: NoticeTone;
  /** Optional heading. The body alone is enough for a one line confirmation. */
  title?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const t = TONE[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live={tone === 'error' ? 'assertive' : 'polite'}
      className={`flex items-start gap-2.5 border border-rule border-l-2 ${t.edge}
                  bg-paper-sunk px-3.5 py-2.5 text-sm ${className}`}
    >
      <span aria-hidden className={`font-record mt-px shrink-0 text-xs font-medium ${t.mark}`}>
        {GLYPH[tone]}
      </span>
      <span className="min-w-0 flex-1">
        <span className="sr-only">{t.label}. </span>
        {title && <span className="block font-medium text-ink">{title}</span>}
        {children && <span className="block text-ink-soft">{children}</span>}
      </span>
    </div>
  );
}
