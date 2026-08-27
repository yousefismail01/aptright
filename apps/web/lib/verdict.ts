import type { Report } from '@aptright/contracts';

/**
 * Turn the record into a decision.
 *
 * A renter does not want a score, they want to know whether to go see the
 * place and what to ask when they do. The number stays available, but it stops
 * being the first thing on the page.
 *
 * Nothing here characterises a landlord. Every line is a restatement of a
 * public record, and the wording stays descriptive: what is on file, how it
 * compares, what to check.
 */

export type VerdictTone = 'good' | 'mixed' | 'bad' | 'unknown';

/**
 * NOTE ON `ask`: no longer rendered. It still distinguishes "Worth seeing, with
 * questions" from "A mixed record" in the headline, so it is computed rather
 * than deleted.
 */
export interface Verdict {
  tone: VerdictTone;
  headline: string;
  detail: string;
  good: string[];
  bad: string[];
  ask: string[];
}

export function buildVerdict(report: Report): Verdict {
  const m = report.metrics;
  const score = report.score?.subScores.buildingCondition.value ?? null;
  const bm = report.benchmarks;
  const stab = report.rentStabilization;

  const good: string[] = [];
  const bad: string[] = [];
  const ask: string[] = [];

  // UNSCOREABLE IS NOT THE SAME AS UNKNOWN.
  //
  // These two states were collapsed, and the result was a building with 29 open
  // hazardous violations announcing "We have no record for this building".
  // A renter reads that as reassurance. It was the opposite of the truth, on
  // the one page where being wrong in that direction matters most.
  //
  // A building can be missing from the city's records entirely, or present with
  // a record we decline to score. The second happens whenever HPD has no
  // registration on file, because without one the unit count PLUTO reports
  // cannot be trusted enough to divide by. That is a reason to withhold a
  // number, never a reason to deny the violations underneath it.
  if (!m || score === null) {
    const onFile = report.violations.totalOnFile;
    const openHazUnscored = m ? m.openViolationsB + m.openViolationsC : 0;

    if (onFile === 0) {
      /*
       * NOT HOUSING IS A DIFFERENT ANSWER FROM NOT ON FILE.
       *
       * Someone searched a Staten Island address and was told "we have no
       * record for this building -- common for small buildings". The lot was in
       * PLUTO the whole time, recorded with zero residential units. We were
       * guessing at a reason, and guessing wrong, on the one page where being
       * confidently wrong costs the most.
       *
       * When the record says the lot is not residential, say that instead.
       */
      const notHousing = report.dataQuality.some((n) => n.code === 'LOT_NOT_RESIDENTIAL');
      if (notHousing) {
        return {
          tone: 'unknown',
          headline: 'This lot is not housing',
          detail:
            'The city records no residential units here, so there is no housing record to ' +
            'report on. If you were expecting an apartment at this address, the building may ' +
            'sit on a neighbouring tax lot — one lot can carry several street addresses.',
          good: [],
          bad: [],
          ask: ['Ask the landlord for the building’s HPD registration number.'],
        };
      }
      return {
        tone: 'unknown',
        headline: 'We have no record for this building',
        detail:
          'That is not the same as a clean record. The city may simply not have this address ' +
          'on file, which is common for small buildings.',
        good: [],
        bad: [],
        ask: ['Ask the landlord for the building’s HPD registration number.'],
      };
    }

    const bads = [
      `${onFile.toLocaleString()} violation${onFile === 1 ? '' : 's'} on file with the city`,
    ];
    if (openHazUnscored > 0) {
      bads.unshift(
        `${openHazUnscored} open hazardous violation${openHazUnscored === 1 ? '' : 's'}`,
      );
    }

    return {
      tone: openHazUnscored > 0 ? 'bad' : 'mixed',
      headline: 'A record we cannot score',
      detail:
        `The city holds ${onFile.toLocaleString()} violation${onFile === 1 ? '' : 's'} for this `
        + 'address, but no HPD registration, so there is no reliable apartment count to measure '
        + 'them against. Read the violations themselves rather than looking for a number.',
      good: [],
      bad: bads,
      ask: [
        'Ask the landlord for the building’s HPD registration number.',
        'Ask which of the violations below have actually been corrected.',
      ],
    };
  }

  const openHaz = m.openViolationsB + m.openViolationsC;
  const medianOpen = bm?.openHazardous?.median ?? null;

  // --- what is wrong ---
  if (openHaz > 0) {
    const worse = medianOpen !== null && openHaz > medianOpen * 3;
    bad.push(
      `${openHaz} open hazardous violation${openHaz === 1 ? '' : 's'}` +
      (medianOpen !== null ? `, against a typical ${Math.round(medianOpen)} nearby` : ''),
    );
    if (worse) {
      ask.push('Ask which of the open violations affect the apartment you would rent.');
    }
  }

  // From the server-side aggregate rather than the list, so the verdict does
  // not force the whole violation array into the page to name one violation.
  const worstOpen = report.openHazardous.worst?.violationClass === 'C'
    ? report.openHazardous.worst
    : null;
  if (worstOpen) {
    ask.push(
      `There is an open ${CATEGORY_WORD[worstOpen.category] ?? worstOpen.category} violation ` +
      `from ${formatMonth(worstOpen.issuedDate)}. Ask when it will be corrected.`,
    );
  }

  // --- repairs ---
  if (m.cureRate !== null) {
    const pct = Math.round(m.cureRate * 100);
    const medianCure = bm?.cureRate?.median ?? null;
    const aboveTypical = medianCure !== null && m.cureRate > medianCure;
    if (aboveTypical) {
      good.push(`Fixes ${pct}% of violations on time, better than most landlords nearby`);
    } else {
      bad.push(`Fixes only ${pct}% of violations by the city’s deadline`);
      ask.push('Ask who handles repairs and how quickly they respond.');
    }
  }

  // --- rent regulation ---
  if (stab?.status === 'registered' && (stab.latestUnits ?? 0) > 0) {
    good.push(
      `${stab.latestUnits} apartment${stab.latestUnits === 1 ? '' : 's'} here are rent stabilized`,
    );
    ask.push('Ask whether this specific apartment is rent stabilized, and get it in writing.');
  } else if (stab?.status === 'likely') {
    good.push('The building’s age and size suggest rent stabilization');
    ask.push('Ask whether this apartment is rent stabilized, and get it in writing.');
  }

  // --- transit ---
  //
  // A subway line is a nice thing about a location. It is not a mitigating fact
  // about a building's condition, and listing it under "in its favor" beside
  // 1,509 open hazardous violations reads as though we are arguing the case for
  // the landlord. It earns a place only when the record has something else
  // going for it; on a heavy building it belongs in the neighbourhood section,
  // where it already appears.
  const nearest = report.location?.stations[0];
  if (nearest && nearest.walkMinutes <= 10 && good.length > 0) {
    good.push(
      `${nearest.routes.join('/')} train about ${nearest.walkMinutes} minutes away`,
    );
  }

  if (openHaz === 0) good.unshift('No open hazardous violations on file');

  // --- overall shape ---
  //
  // The composite is normalised per apartment, which is right: a 200 unit
  // building should not be marked down for being large. But normalising can
  // also bury an absolute number that a person moving into one of those
  // apartments would want shouted at them. A Brooklyn building with 1,509 open
  // hazardous violations against a typical 7, fixing 0.8% of them by the city's
  // deadline, scored 51 and read "worth seeing, with questions".
  //
  // RedFlags already states the principle this violates: deal-breakers must
  // never be averaged away by a composite score. So the composite gets a veto,
  // not the last word. A building in the worst tenth of its own size bracket
  // cannot be described as worth seeing however well the arithmetic treats it.
  const extremeForItsSize = bm?.openHazardous?.worseThanPct !== null
    && bm?.openHazardous?.worseThanPct !== undefined
    && bm.openHazardous.worseThanPct >= 90;

  /**
   * A CLEAN SLATE UNDER A LANDLORD WHO DOES NOT KEEP ONE.
   *
   * The score stopped weighing resolved history when the backtest showed a
   * violation fixed on time carries no information about the next one. That
   * makes it a better forecast and it takes something away: a building could
   * score 88 today on the strength of an empty slate while its owner has been
   * cited three hundred times and meets the city's deadline 7% of the time.
   *
   * The score should not go back to blending those -- one number that is
   * quietly two claims is how "43" became impossible to interpret. But the
   * verdict is prose, and prose can hold both. This is the sentence a renter
   * signing a two year lease is owed, and the fact behind it was already on the
   * page, three sections down, where nobody looks first.
   */
  const poorRepairRecord =
    m.cureRate !== null
    && m.cureRateN >= 10
    && m.cureRate < 0.25
    && (bm?.cureRate?.median == null || m.cureRate < bm.cureRate.median);

  let tone: VerdictTone;
  let headline: string;
  if (score >= 75 && openHaz === 0 && poorRepairRecord) {
    tone = 'mixed';
    headline = 'Clean today, but look at the repair record';
  } else if (score >= 75 && openHaz === 0) {
    tone = 'good';
    headline = 'Nothing here should stop you';
  } else if (extremeForItsSize) {
    tone = 'bad';
    headline = 'Go in with your eyes open';
  } else if (score >= 50 || (medianOpen !== null && openHaz <= medianOpen * 2)) {
    tone = 'mixed';
    headline = ask.length > 0 ? 'Worth seeing, with questions' : 'A mixed record';
  } else {
    tone = 'bad';
    headline = 'Go in with your eyes open';
  }

  // Said first, not buried: this is the whole reason the headline changed.
  if (score >= 75 && openHaz === 0 && poorRepairRecord) {
    bad.unshift(
      `Nothing is outstanding right now, but this landlord has met the city’s deadline on `
      + `only ${Math.round(m.cureRate! * 100)}% of ${m.cureRateN} violations`,
    );
    ask.unshift('Ask how quickly repairs get made once you have reported them.');
  }

  const detail =
    bad.length > 0
      ? `${bad[0]}.${good.length > 0 ? ` On the other hand, ${lowerFirst(good[0]!)}.` : ''}`
      : good.length > 0
        ? `${good[0]}.`
        : 'The city holds only a thin record for this building.';

  return { tone, headline, detail, good, bad, ask: ask.slice(0, 3) };
}

const CATEGORY_WORD: Record<string, string> = {
  lead: 'lead paint', heat: 'heat or hot water', mold: 'mold', pests: 'pest',
  safety: 'fire safety', leak: 'water leak', electrical: 'electrical', gas: 'gas',
  structural: 'structural', plumbing: 'plumbing', vacate: 'vacate order',
};

function lowerFirst(s: string) {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function formatMonth(iso: string) {
  if (!iso) return 'an earlier date';
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}
