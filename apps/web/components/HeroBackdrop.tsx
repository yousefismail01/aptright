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
 * WHY IT OCCUPIES A BOX RATHER THAN THE WHOLE SECTION. The hero is wide and
 * short, so `cover` across its full width scales the photograph to that width
 * and puts the Empire State Building -- which sits mid-frame in the original --
 * squarely behind the headline. Confining the layer to the right two thirds
 * makes `cover` solve the composition instead: the same centre of the photo now
 * lands around 70% of the viewport, clear of every line of text, and the
 * smaller box scales the city down so more of it is visible at once.
 *
 * The mask percentages below are relative to this box, not to the section.
 *
 * ITS WEIGHT AND ITS TREATMENT ARE TOKENS, not values written here. On paper it
 * is warmed toward the stock and held at a fifth. At night it has to be
 * darkened before it is faded, because the sky is the brightest part of the
 * frame and survives every reduction that kills the buildings -- fading alone
 * leaves a glow where a skyline should be. Both answers sit beside the palette
 * in globals.css, under `.hero-photo`.
 *
 * WHY IT IS STILL FAINT. The hero's job is one headline and one input. Held at
 * roughly a fifth of its weight and warmed toward the paper stock, the photo
 * reads as atmosphere -- enough to say New York before anyone reads a word,
 * never enough to compete with the words.
 *
 * The file itself lives at apps/web/public/hero-skyline.jpg.
 */
export function HeroBackdrop() {
  return (
    <div
      aria-hidden
      className="hero-photo pointer-events-none absolute inset-y-0 right-0 w-full select-none
                 bg-[url('/hero-skyline.jpg')] bg-cover bg-bottom bg-no-repeat
                 md:w-[66%]"
      style={{
        // Two masks, multiplied. The horizontal one feathers the left edge of
        // the box so the city arrives out of the paper rather than starting at
        // a seam, and keeps it off the longest line of the paragraph. The
        // vertical one softens only the top: the buildings keep their feet on
        // the rule that closes the section, because fading them at the bottom
        // too made them float in a haze that read as a rendering fault rather
        // than a photograph.
        maskImage:
          'linear-gradient(90deg, transparent 0%, #000 46%, #000 100%),'
          + ' linear-gradient(180deg, transparent 0%, #000 24%, #000 100%)',
        WebkitMaskImage:
          'linear-gradient(90deg, transparent 0%, #000 46%, #000 100%),'
          + ' linear-gradient(180deg, transparent 0%, #000 24%, #000 100%)',
        maskComposite: 'intersect',
        WebkitMaskComposite: 'source-in',
      }}
    />
  );
}
