import type { Report } from '@aptscore/contracts';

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

  if (!m || score === null) {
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

  const worstOpen = [...report.violations.unit, ...report.violations.building]
    .filter((v) => v.outcome === 'open' && v.violationClass === 'C')
    .sort((a, b) => b.issuedDate.localeCompare(a.issuedDate))[0];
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
  const nearest = report.location?.stations[0];
  if (nearest && nearest.walkMinutes <= 10) {
    good.push(
      `${nearest.routes.join('/')} train about ${nearest.walkMinutes} minutes away`,
    );
  }

  if (openHaz === 0) good.unshift('No open hazardous violations on file');

  // --- overall shape ---
  let tone: VerdictTone;
  let headline: string;
  if (score >= 75 && openHaz === 0) {
    tone = 'good';
    headline = 'Nothing here should stop you';
  } else if (score >= 50 || (medianOpen !== null && openHaz <= medianOpen * 2)) {
    tone = 'mixed';
    headline = ask.length > 0 ? 'Worth seeing, with questions' : 'A mixed record';
  } else {
    tone = 'bad';
    headline = 'Go in with your eyes open';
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
