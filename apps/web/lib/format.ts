import type { Report } from '@aptscore/contracts';

export const CLASS_LABEL: Record<string, string> = {
  A: 'Class A — non-hazardous (90 days to correct)',
  B: 'Class B — hazardous (30 days to correct)',
  C: 'Class C — immediately hazardous (21 days to correct)',
  // HPD's fourth class, shown on HPD Online beside the others. It covers both
  // administrative failures and vacate orders, so it carries little severity
  // meaning on its own.
  I: 'Class I — information (severity depends on the violation itself)',
};

export const CATEGORY_LABEL: Record<string, string> = {
  vacate: 'Vacate order', lead: 'Lead paint', heat: 'Heat / hot water', gas: 'Gas',
  safety: 'Fire & life safety', mold: 'Mold', electrical: 'Electrical',
  leak: 'Water leak', structural: 'Structural', pests: 'Pests',
  plumbing: 'Plumbing', disrepair: 'Disrepair', paint: 'Paint / plaster',
  sanitation: 'Refuse / sanitation', administrative: 'Registration & signage',
  other: 'Other',
};

/**
 * One plain-English sentence describing the score.
 *
 * Deliberately descriptive, never conclusory: it says what the records show and
 * when, and it never characterises the landlord. "HPD issued a Class C
 * violation on <date>" is a fact; "this landlord is negligent" is an opinion we
 * have no business publishing about a named business.
 */
export function verdictSentence(report: Report): string {
  const { score, metrics } = report;
  if (!score || score.composite === null) {
    const reason = score?.subScores.buildingCondition.unscoreableReason;
    if (reason === 'UNIT_COUNT_UNKNOWN') {
      return 'We could not score this building because the city has no residential unit count for it, so its violation record cannot be compared fairly to other buildings.';
    }
    return 'We could not find this building in HPD records, so there is nothing to score. That is not the same as a clean record.';
  }
  const openSevere = (metrics?.openViolationsB ?? 0) + (metrics?.openViolationsC ?? 0);
  const parts: string[] = [];
  parts.push(
    score.composite >= 80 ? 'This building’s violation record is better than most.'
      : score.composite >= 55 ? 'This building has a mixed violation record.'
      : 'This building has a heavy violation record.',
  );
  if (openSevere > 0) {
    parts.push(
      `HPD currently lists ${openSevere} open hazardous violation${openSevere === 1 ? '' : 's'}.`,
    );
  } else if (metrics) {
    parts.push('HPD lists no open hazardous violations.');
  }
  return parts.join(' ');
}

export function scoreColor(v: number): string {
  if (v >= 80) return 'text-emerald-700';
  if (v >= 55) return 'text-amber-700';
  return 'text-rose-700';
}
