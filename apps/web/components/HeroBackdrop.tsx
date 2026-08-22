/**
 * The skyline behind the hero.
 *
 * DECORATION, NOT CONTENT. It carries no information a reader needs, so it is
 * `aria-hidden`, it never sits above the text in the stacking order, and it is
 * drawn as a CSS background rather than an <img>: if the file is missing or
 * fails to load, a background renders as nothing at all, where an <img> would
 * leave a broken-image glyph in the middle of the landing page. That matters
 * because this is the first thing a first-time visitor sees.
 *
 * WHY IT IS SO FAINT. The hero's job is one headline and one input. A photo at
 * full strength competes with both and drags the paragraph's contrast down
 * toward the floor, so the image is held at a tenth of its weight, desaturated
 * toward the paper's warmth, and masked away entirely on the left where the
 * words are. What survives on the right is atmosphere: enough to say New York
 * before anyone reads a word, not enough to read through.
 *
 * The file itself lives at apps/web/public/hero-skyline.jpg.
 */
export function HeroBackdrop() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 select-none
                 bg-[url('/hero-skyline.jpg')] bg-cover bg-[position:70%_bottom] bg-no-repeat
                 opacity-[0.06] md:opacity-[0.14]"
      style={{
        // Warm it toward the paper stock and pull the contrast down, so the
        // photo reads as a watermark on the page rather than a picture behind it.
        filter: 'saturate(0.35) contrast(0.85) sepia(0.18)',
        // Two masks, multiplied. The horizontal one clears the left half,
        // where the headline, the paragraph and the search box live, and lets
        // the skyline arrive gradually rather than starting at an edge. The
        // vertical one only softens the top: the buildings keep their feet on
        // the rule that closes the section, because fading them out at the
        // bottom too made them float in a haze that read as a rendering fault
        // rather than a photograph.
        maskImage:
          'linear-gradient(90deg, transparent 8%, #000 64%, #000 100%),'
          + ' linear-gradient(180deg, transparent 0%, #000 26%, #000 100%)',
        WebkitMaskImage:
          'linear-gradient(90deg, transparent 8%, #000 64%, #000 100%),'
          + ' linear-gradient(180deg, transparent 0%, #000 26%, #000 100%)',
        maskComposite: 'intersect',
        WebkitMaskComposite: 'source-in',
      }}
    />
  );
}
