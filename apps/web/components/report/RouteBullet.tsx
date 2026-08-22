/**
 * THE SUBWAY BULLET.
 *
 * These are not colours we picked. The MTA specifies them, they are printed on
 * every station sign and every map in the system, and a New Yorker reads the
 * bullet before they read the letter. Tailwind's `bg-red-600` is an
 * approximation of the 1/2/3 red that a person who rides it every day can tell
 * is wrong, so the hex values here are the MTA's own.
 *
 * This lived twice, once in Location and once in Explore, and the two copies had
 * already drifted: the L was `ink-soft` in one file and `neutral-500` in the
 * other. One definition now.
 */

/** MTA trunk-line colours, from the authority's own signage standards. */
const TRUNK: Record<string, string> = {
  '1': '#EE352E', '2': '#EE352E', '3': '#EE352E',           // Broadway–7th Av
  '4': '#00933C', '5': '#00933C', '6': '#00933C',           // Lexington Av
  '7': '#B933AD',                                            // Flushing
  A: '#0039A6', C: '#0039A6', E: '#0039A6',                  // 8th Av
  B: '#FF6319', D: '#FF6319', F: '#FF6319', M: '#FF6319',    // 6th Av
  N: '#FCCC0A', Q: '#FCCC0A', R: '#FCCC0A', W: '#FCCC0A',    // Broadway
  G: '#6CBE45',                                              // Crosstown
  J: '#996633', Z: '#996633',                                // Nassau St
  L: '#A7A9AC',                                              // 14th St–Canarsie
  S: '#808183',                                              // shuttles
  SIR: '#0039A6',                                            // Staten Island Rwy
};

/** The yellow and grey bullets carry black text on the real signage too. */
const DARK_TEXT = new Set(['N', 'Q', 'R', 'W', 'L', 'S']);

export function RouteBullet({ route, size = 'md' }: {
  route: string;
  /** `sm` for inline runs inside a sentence, `md` for a list. */
  size?: 'sm' | 'md';
}) {
  const bg = TRUNK[route.toUpperCase()] ?? '#191815';
  const dark = DARK_TEXT.has(route.toUpperCase());
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold
                  ${size === 'sm' ? 'h-5 w-5 text-[0.625rem]' : 'h-6 w-6 text-xs'}`}
      style={{ backgroundColor: bg, color: dark ? '#191815' : '#FFFFFF' }}
      title={`${route} train`}
    >
      {route}
    </span>
  );
}
