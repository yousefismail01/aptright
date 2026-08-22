import type { Report } from '@aptscore/contracts';

/**
 * Where a reader can check a violation against the city's own record.
 *
 * HPD Online is keyed by HPD's BuildingID, which most violations carry. Where
 * one is missing, the open-data record for the violation id is still a
 * verifiable source, so every row keeps a link either way.
 */
const BOROUGH_NAME: Record<string, string> = {
  '1': 'Manhattan', '2': 'The Bronx', '3': 'Brooklyn',
  '4': 'Queens', '5': 'Staten Island',
};

/**
 * A readable stand-in when no street address exists for a lot.
 *
 * Nine indexed buildings have none: never registered with HPD, absent from
 * PLUTO, and carrying no violation whose record names a street. They used to
 * render as "BBL 2030410038", which is what somebody saw in the page title
 * after clicking a real address in the search box.
 *
 * A BBL is not opaque, it is three facts stuck together: borough, block, lot.
 * Spelling them out is still not an address, but it is something a person can
 * take to the Department of Finance, which a ten digit number is not.
 */
export function describeBbl(bbl: string): string {
  if (!/^\d{10}$/.test(bbl)) return `BBL ${bbl}`;
  const borough = BOROUGH_NAME[bbl[0]!];
  if (!borough) return `BBL ${bbl}`;
  const block = Number(bbl.slice(1, 6));
  const lot = Number(bbl.slice(6));
  return `${borough}, block ${block} lot ${lot}`;
}

export function violationSourceUrl(v: {
  buildingId: number | null;
  violationId: number;
}): string {
  return v.buildingId
    ? `https://hpdonline.nyc.gov/hpdonline/building/${v.buildingId}/violations`
    : `https://data.cityofnewyork.us/resource/wvxf-dwi5.json?violationid=${v.violationId}`;
}

export const CLASS_LABEL: Record<string, string> = {
  A: 'Class A, non-hazardous. 90 days to correct.',
  B: 'Class B, hazardous. 30 days to correct.',
  C: 'Class C, immediately hazardous. 21 days to correct.',
  // HPD's fourth class, shown on HPD Online beside the others. It covers both
  // administrative failures and vacate orders, so it carries little severity
  // meaning on its own.
  I: 'Class I, informational. Severity depends on the violation itself.',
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
