/**
 * A titled division of a long document. Used by the methodology page and both
 * legal pages, which is why it lives here rather than being declared three
 * times: the last time a component was copied in this codebase, the two copies
 * drifted within a week.
 */
export function Section({
  id, eyebrow, title, children,
}: { id: string; eyebrow: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-rule py-12">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="font-display mt-2 text-3xl md:text-4xl">{title}</h2>
      <div className="mt-5 max-w-measure space-y-4 leading-relaxed text-ink-soft">{children}</div>
    </section>
  );
}

/** The opening block of a long document: label, title, standfirst. */
export function DocumentHead({
  eyebrow, title, standfirst, updated,
}: { eyebrow: string; title: string; standfirst: string; updated: string }) {
  return (
    <>
      <p className="eyebrow rise">{eyebrow}</p>
      <h1
        className="font-display mt-3 text-4xl leading-tight rise md:text-6xl"
        style={{ animationDelay: '40ms' }}
      >
        {title}
      </h1>
      <p
        className="mt-5 max-w-measure text-lg leading-relaxed text-ink-soft rise"
        style={{ animationDelay: '80ms' }}
      >
        {standfirst}
      </p>
      <p className="font-record mt-4 text-xs text-ink-faint">Last updated {updated}</p>
    </>
  );
}
