/**
 * What the reader actually typed, kept for the length of the visit.
 *
 * A report URL is /b/<bbl> and nothing else, which is what makes it short
 * enough to paste into a message -- and it means the address someone searched
 * is gone the moment they arrive. The page then introduces itself with whatever
 * our own records call the building, and for most buildings those are the same
 * string so nobody notices.
 *
 * They are not always the same string. One tax lot can carry several street
 * addresses: search 40 Yukon Avenue on Staten Island and the lot's address on
 * file is 1 Scheffelin Avenue. Correct, and it reads exactly like a lookup that
 * went to the wrong place -- especially in the search box, which is the one
 * element on the page whose whole job is to show what you asked for.
 *
 * SESSION STORAGE, NOT LOCAL. This is worth nothing tomorrow and worth nothing
 * in another tab; it exists to carry one string across one navigation. A tab
 * closes and it goes, which is the correct lifetime for it.
 *
 * NOT IN THE URL, deliberately. A query parameter would ride into shared links,
 * canonical tags and the edge cache key, so a detail that matters to one person
 * for one minute would follow the page everywhere it is ever sent.
 */

const KEY = 'aptright:searched';

type Map = Record<string, string>;

function read(): Map {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as Map) : {};
  } catch {
    // Private mode, a full quota, or something else's JSON under our key.
    return {};
  }
}

/** Remember that this BBL was reached by searching this address. */
export function rememberSearch(bbl: string, label: string | undefined): void {
  if (typeof window === 'undefined' || !label || !/^\d{10}$/.test(bbl)) return;
  try {
    const map = read();
    map[bbl] = label.slice(0, 200);
    // Bounded. Somebody comparing apartments might search a few dozen in a
    // sitting; nothing here is worth an unbounded object in session storage.
    const keys = Object.keys(map);
    if (keys.length > 40) for (const k of keys.slice(0, keys.length - 40)) delete map[k];
    window.sessionStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    // Losing this costs a slightly confusing label, never a broken page.
  }
}

/** What was typed to reach this BBL in this tab, if anything. */
export function searchedLabel(bbl: string): string | null {
  if (typeof window === 'undefined') return null;
  return read()[bbl] ?? null;
}
