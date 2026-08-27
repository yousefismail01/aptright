import { query } from './db';

/**
 * How current the records are, for saying so out loud.
 *
 * WHICH DATE. Four datasets sit behind a report and they move at different
 * speeds: violations are restamped daily, PLUTO lands a few times a year. Taking
 * the oldest would print May against a violation record from yesterday, which
 * understates the thing that actually changes; taking the newest and calling it
 * "the data" would overstate the rest.
 *
 * So this reports the violation date specifically and says so in the wording.
 * It is the figure a reader is deciding on, it is the one that moves, and the
 * per-dataset detail is already on the report in "Where this comes from".
 */
export interface Freshness {
  /** ISO date of the newest violation record the city has published to us. */
  violationsAsOf: string | null;
  /** Same, formatted for reading: "21 August 2026". */
  label: string | null;
}

export async function freshness(): Promise<Freshness> {
  try {
    const [row] = await query<{ data_as_of: Date | null }>(
      `SELECT data_as_of FROM aptright.dataset_versions WHERE dataset = 'hpd_violations'`);
    const d = row?.data_as_of ?? null;
    if (!d) return { violationsAsOf: null, label: null };
    return {
      violationsAsOf: d.toISOString().slice(0, 10),
      label: d.toLocaleDateString('en-GB', {
        day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
      }),
    };
  } catch {
    // Never fail a page over a date. Saying nothing is better than saying wrong.
    return { violationsAsOf: null, label: null };
  }
}
