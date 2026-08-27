import type { RentStabilization, StabilizationReason } from '@aptright/contracts';
import { query } from './db';

/**
 * What the record says about rent stabilization in this building.
 *
 * NEVER ASSERTS AN APARTMENT'S STATUS. A building can hold stabilized and
 * market-rate units side by side, and a given unit's status turns on its own
 * rent history, which no public dataset contains. Everything here is stated at
 * the building level, sourced, and pointed at Ask HCR for the authoritative
 * per-apartment answer. Getting this wrong would be both a legal problem and a
 * genuine disservice: a renter who believes they are stabilised when they are
 * not will not fight a rent increase they could have fought.
 */
export async function rentStabilization(
  bbl: string,
  yearBuilt: number | null,
  unitCountRes: number | null,
  buildingClass: string | null,
): Promise<RentStabilization | null> {
  // Never present "41 of 30 apartments". PLUTO's residential unit count is
  // contradicted by the city's own stabilized count for about 4% of buildings,
  // so the denominator is only shown when it is at least as large as the
  // numerator. See db/migrations/015.
  const [r] = await query<{
    counts: Record<string, number>;
    latest_year: number | null; latest_units: number | null;
    earliest_year: number | null; earliest_units: number | null;
    peak_units: number | null; latest_source_url: string | null;
    j51: boolean; a421: boolean;
  }>(
    `SELECT counts, latest_year, latest_units, earliest_year, earliest_units,
            peak_units, latest_source_url, j51, a421
       FROM aptright.rent_stabilization WHERE bbl = $1`,
    [bbl],
  );

  const reasons: StabilizationReason[] = [];
  const series = r
    ? Object.entries(r.counts)
        .map(([year, units]) => ({ year: Number(year), units: Number(units) }))
        .sort((a, b) => a.year - b.year)
    : [];

  const latestUnits = r?.latest_units ?? null;
  const latestYear = r?.latest_year ?? null;

  let status: RentStabilization['status'];

  const denominatorIsSound =
    unitCountRes !== null && latestUnits !== null && unitCountRes >= latestUnits;

  if (latestUnits !== null && latestUnits > 0) {
    // A recorded figure from the city's own tax bill. Not an inference.
    status = 'registered';
    reasons.push({
      tone: 'positive',
      // "For 2024", not "on the 2024 bill". The figure is the registration for
      // that year, printed on the statement issued the following June.
      text:
        `The owner registered ${latestUnits} rent-stabilized apartment` +
        `${latestUnits === 1 ? '' : 's'} here for ${latestYear}` +
        (denominatorIsSound ? `, out of ${unitCountRes}.` : '.'),
    });
  } else if (r && latestUnits === 0) {
    status = 'none_recorded';
    reasons.push({
      tone: 'negative',
      text: `No rent-stabilized apartments were registered here for ${latestYear}.`,
    });
  } else if (yearBuilt !== null && yearBuilt < 1974 && (unitCountRes ?? 0) >= 6) {
    // No tax-bill record, so fall back to the standard inference.
    status = 'likely';
    reasons.push({
      tone: 'positive',
      text:
        `Built in ${yearBuilt} with ${unitCountRes} apartments. Buildings put up before 1974 ` +
        'with six or more units are generally rent stabilized unless they were removed from it.',
    });
  } else if (yearBuilt !== null && yearBuilt < 1974 && (unitCountRes ?? 0) >= 3) {
    status = 'possible';
    reasons.push({
      tone: 'neutral',
      text:
        `Built in ${yearBuilt}, but with only ${unitCountRes} apartments — below the six-unit ` +
        'threshold that usually brings a pre-1974 building into stabilization.',
    });
  } else if (yearBuilt !== null && yearBuilt >= 1974) {
    status = 'unlikely';
    reasons.push({
      tone: 'negative',
      text:
        `Built in ${yearBuilt}. Buildings completed after 1974 are generally not stabilized ` +
        'unless a tax benefit brought them in.',
    });
  } else {
    status = 'unknown';
    reasons.push({
      tone: 'neutral',
      text: 'We have no tax-bill record and not enough building detail to say either way.',
    });
  }

  // Tax benefits carry a stabilization condition for their term.
  if (r?.j51) {
    reasons.push({
      tone: 'positive',
      text: 'This building has received a J-51 tax benefit, which requires stabilization for its term.',
    });
  }
  if (r?.a421) {
    reasons.push({
      tone: 'positive',
      text: 'This building has received a 421-a tax benefit, which requires stabilization for its term.',
    });
  }

  // A shrinking count is the deregulation signal worth flagging.
  const peak = r?.peak_units ?? null;
  const declineSincePeak =
    peak !== null && latestUnits !== null && peak > latestUnits ? peak - latestUnits : null;
  if (declineSincePeak !== null && declineSincePeak > 0) {
    reasons.push({
      tone: 'warning',
      text:
        `The registered count has fallen from ${peak} to ${latestUnits} since ` +
        `${r?.earliest_year}. Units leave stabilization for several reasons, and the ` +
        'registration does not say which applied here.',
    });
  }

  if (!r && yearBuilt === null) return null;

  return {
    status,
    latestUnits,
    latestYear,
    totalUnits: denominatorIsSound ? unitCountRes : null,
    peakUnits: peak,
    declineSincePeak,
    sourceUrl: r?.latest_source_url ?? null,
    reasons,
    series,
    buildingClass,
  };
}
