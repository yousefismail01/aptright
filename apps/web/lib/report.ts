import {
  type Report,
  type ReportRequest,
  type ViolationRecord,
  type DataQualityNotice,
  type BuildingMetrics,
  type DatasetVersion,
  type OpenHazardousSummary,
  type Trend,
  type TrendYear,
} from "@aptscore/contracts";
import { scoreBuilding, SCORING_CONFIG, type ScoredViolation } from "@aptscore/scoring";
import { normalizeApartment, matchesUnit } from "@aptscore/contracts";
import { query } from "./db";
import { cacheGet, cacheSet } from "./cache";
import { nearbyLocation } from "./location";
import { landlordPortfolio } from "./landlord";
import { rentStabilization } from "./stabilization";
import { benchmarksFor } from "./benchmarks";
import { describeBbl } from './format';

const CACHE_TTL_SECONDS = 60 * 60 * 24;
/** Bound the per-request row count; the score decays old violations to nothing anyway. */
const VIOLATION_LIMIT = 1_000;
/**
 * How old a dataset's *publication date* may be before we flag it as stale.
 *
 * Per-dataset, because the city publishes these on wildly different cadences.
 * A single budget is wrong in both directions: 45 days would flag PLUTO on
 * every report forever (it ships a few times a year, so it is normally months
 * old and perfectly current), while letting HPD violations go three weeks
 * without complaint even though they update daily. A staleness badge that
 * cries wolf on every report teaches people to ignore it, which costs more
 * than not having one.
 */
const FRESHNESS_BUDGET_DAYS: Record<string, number> = {
  hpd_violations: 7, // published daily
  hpd_registrations: 60, // rolls continuously as owners re-register
  hpd_contacts: 60,
  pluto_latest: 270, // a few releases a year
};
const DEFAULT_FRESHNESS_BUDGET_DAYS = 60;

interface TrendRow {
  yr: number;
  issued: number;
  assessable: number;
  on_time: number;
  still_open: number;
}

interface MetricsRow {
  bbl: string;
  bin: string | null;
  in_pluto: boolean;
  in_hpd_registration: boolean;
  building_count_on_lot: number | null;
  unit_count_res: number | null;
  unit_count_total: number | null;
  unit_count_effective: number | null;
  unit_count_corrected: boolean;
  year_built: number | null;
  building_class: string | null;
  num_floors: string | null;
  nta: string | null;
  open_violations_a: number;
  open_violations_b: number;
  open_violations_c: number;
  total_violations_3yr: number;
  violations_per_unit_per_year: string | null;
  cure_rate: string | null;
  cure_rate_n: number;
  worse_than_pct_nta: number | null;
  nta_sample_size: number | null;
  dismissed_violations: number | null;
  complaints_3yr: number | null;
  complaints_emergency_3yr: number | null;
  complaints_open: number | null;
  evictions_3yr: number | null;
  evictions_total: number | null;
  last_eviction_date: Date | null;
  address: string | null;
  lat: number | null;
  lon: number | null;
  head_officer_name: string | null;
  managing_agent_name: string | null;
  registration_expiry: Date | null;
  last_refreshed_at: Date;
}

interface ViolationRow {
  violationid: number;
  buildingid: number | null;
  violation_class: "A" | "B" | "C";
  category: ViolationRecord["category"];
  outcome: ViolationRecord["outcome"];
  status: string | null;
  description: string | null;
  issued_date: Date | null;
  deadline: Date | null;
  apartment: string | null;
  rentimpairing: boolean | null;
}

/**
 * Does this BBL name a real New York City tax lot?
 *
 * WHY THIS EXISTS. Building reports are server rendered and cached for thirty
 * days. A ten digit BBL has ten billion possible values, so without this check
 * anyone can walk the number space and have us render, and then permanently
 * cache, a page per request. Each render is five queries against a database
 * billed by the second. That is a cost amplifier, not just a load problem.
 *
 * Two primary key lookups. A lot the city has never heard of gets a 404 before
 * any of the expensive work starts. A real lot with no HPD record still renders
 * and still says so, which is the whole point of the "not in HPD" notice.
 */
/** pg hands back `numeric` as a string; null and unparseable both mean "no". */
function num(v: string | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export async function bblExists(bbl: string): Promise<boolean> {
  if (!/^\d{10}$/.test(bbl)) return false;
  try {
    const rows = await query<{ ok: boolean }>(
      `SELECT (EXISTS (SELECT 1 FROM aptscore.building_metrics WHERE bbl = $1)
            OR EXISTS (SELECT 1 FROM aptscore.pluto WHERE bbl = $1)) AS ok`,
      [bbl],
    );
    return rows[0]?.ok === true;
  } catch {
    // A database blip should not turn every address into a 404. Failing open
    // here costs a render; failing closed would take the product down.
    return true;
  }
}

/**
 * The dozen numbers the summary panels need, computed here instead of in the
 * browser from a list of six hundred records.
 *
 * Scoped to open Class B and C so it matches the headline count exactly. An
 * earlier version of this arithmetic counted every class and printed "113 of
 * them" beneath a headline of 109, which is the kind of error that costs a
 * records product its only asset.
 */
function summarizeOpenHazardous(
  rows: ViolationRecord[],
  truncated: boolean,
): OpenHazardousSummary {
  const severe = rows.filter(
    (v) => v.outcome === 'open' && (v.violationClass === 'B' || v.violationClass === 'C'),
  );

  const counts = new Map<string, number>();
  for (const v of severe) counts.set(v.category, (counts.get(v.category) ?? 0) + 1);

  const DAY = 86_400_000;
  const now = Date.now();
  const overruns: number[] = [];
  for (const v of severe) {
    if (!v.correctByDate) continue;
    const t = Date.parse(v.correctByDate);
    if (!Number.isFinite(t)) continue;
    const over = Math.floor((now - t) / DAY);
    if (over > 0) overruns.push(over);
  }
  overruns.sort((a, b) => a - b);
  const mid = Math.floor(overruns.length / 2);
  const medianDays = overruns.length === 0 ? null
    : overruns.length % 2 ? overruns[mid]!
      : Math.round((overruns[mid - 1]! + overruns[mid]!) / 2);

  const oldest = severe.reduce<ViolationRecord | null>(
    (a, b) => (a === null || a.issuedDate <= b.issuedDate ? a ?? b : b), null);

  // Class C outranks B; among equals the oldest still open is the worst.
  const worst = severe.reduce<ViolationRecord | null>((a, b) => {
    if (a === null) return b;
    if (a.violationClass !== b.violationClass) return a.violationClass === 'C' ? a : b;
    return a.issuedDate <= b.issuedDate ? a : b;
  }, null);

  return {
    count: severe.length,
    byCategory: [...counts.entries()]
      .map(([category, n]) => ({ category, n }))
      .sort((a, b) => b.n - a.n),
    oldestIssuedDate: oldest?.issuedDate ?? null,
    overdue: overruns.length,
    overdueMedianDays: medianDays,
    truncated,
    worst: worst
      ? {
        category: worst.category,
        violationClass: worst.violationClass,
        issuedDate: worst.issuedDate,
      }
      : null,
  };
}

/**
 * Direction of travel, from the yearly on-time correction rate.
 *
 * Two windows: the two most recent complete years against the years before
 * them. Each needs at least MIN_ASSESSABLE violations whose deadline has
 * passed, because a rate off four records is noise wearing a number's clothes.
 *
 * The threshold is fifteen percentage points. Below that, two windows of a
 * building's own record differ by about as much as chance, and calling that a
 * change would put a finding on a coin flip.
 */
const MIN_ASSESSABLE = 10;
const CHANGE_POINTS = 15;

function summarizeTrend(years: TrendYear[]): Trend {
  const empty: Trend = {
    years, direction: 'unknown', recentRate: null, priorRate: null, changePoints: null,
  };
  if (years.length < 2) return empty;

  const cutoff = years[years.length - 1]!.year - 1;   // the last two complete years
  const recent = years.filter((y) => y.year >= cutoff);
  const prior = years.filter((y) => y.year < cutoff);

  const sum = (rows: TrendYear[], k: 'assessable' | 'onTime') =>
    rows.reduce((n, y) => n + y[k], 0);

  const nRecent = sum(recent, 'assessable');
  const nPrior = sum(prior, 'assessable');
  if (nRecent < MIN_ASSESSABLE || nPrior < MIN_ASSESSABLE) return empty;

  const recentRate = sum(recent, 'onTime') / nRecent;
  const priorRate = sum(prior, 'onTime') / nPrior;
  const points = Math.round((recentRate - priorRate) * 100);

  return {
    years,
    direction: points >= CHANGE_POINTS ? 'improving'
      : points <= -CHANGE_POINTS ? 'worsening' : 'steady',
    recentRate: Math.round(recentRate * 1000) / 1000,
    priorRate: Math.round(priorRate * 1000) / 1000,
    changePoints: points,
  };
}

export async function buildReport(req: ReportRequest): Promise<Report> {
  const bbl = req.suggestion.bbl;
  const unit = normalizeApartment(req.unit ?? null);

  const key = `report:v1:${bbl}:${unit ?? "-"}`;
  const cached = await cacheGet<Report>(key);
  if (cached) return cached;

  // Issued together, not one after another. These five queries do not depend on
  // each other, and each round trip to a managed database costs far more than
  // the query itself -- awaiting them in sequence spent most of the request
  // waiting rather than working.
  const [metricsRows, violationRows, totalRows, sources, landlord, trendRows] =
    await Promise.all([
    query<MetricsRow>(`SELECT * FROM aptscore.building_metrics WHERE bbl = $1`, [bbl]),
    query<ViolationRow>(
      `SELECT violationid, buildingid, violation_class, category, outcome, status,
              description, issued_date, deadline, apartment, rentimpairing
       FROM aptscore.violation_scored
       WHERE bbl = $1
       ORDER BY issued_date DESC NULLS LAST
       LIMIT ${VIOLATION_LIMIT}`,
      [bbl],
    ),
    query<{ n: string }>(
      `SELECT count(*)::text AS n FROM aptscore.violation_scored WHERE bbl = $1`,
      [bbl],
    ),
    loadSources(),
    landlordPortfolio(bbl).catch(() => null),
    query<TrendRow>(
      `SELECT extract(year from issued_date)::int          AS yr,
              count(*)::int                                 AS issued,
              count(*) FILTER (WHERE deadline < current_date
                                 AND outcome <> 'dismissed')::int AS assessable,
              count(*) FILTER (WHERE outcome = 'closedOnTime')::int AS on_time,
              count(*) FILTER (WHERE outcome = 'open')::int  AS still_open
         FROM aptscore.violation_scored
        WHERE bbl = $1
          AND issued_date >= date_trunc('year', current_date) - INTERVAL '6 years'
          AND issued_date <  date_trunc('year', current_date)
        GROUP BY 1 ORDER BY 1`,
      [bbl],
    ).catch(() => [] as TrendRow[]),
    // Independent of the violation data: a building we hold no HPD records for
    // still has trains and parks near it, and that is genuinely useful.
  ]);
  const metricsRow = metricsRows[0];
  const totalOnFile = Number(totalRows[0]?.n ?? violationRows.length);

  const notices: DataQualityNotice[] = [];
  const metrics = metricsRow ? toMetrics(metricsRow, notices) : null;

  if (!metrics) {
    // No row at all: the lot is in neither PLUTO nor HPD violations. Say so.
    notices.push({
      code: "BUILDING_NOT_IN_HPD",
      severity: "warning",
      message:
        "We have no records for this building in HPD or PLUTO data. " +
        "That is not a clean record -- it means we could not find it at all.",
    });
  }

  // Needs `metrics` for the PLUTO fallback (year built, unit count), so it runs
  // after the metrics row is shaped.
  const stabilization = metrics
    ? await rentStabilization(
        bbl, metrics.yearBuilt, metrics.unitCountRes, metrics.buildingClass,
      ).catch(() => null)
    : null;

  /**
   * The lot itself, for the buildings we hold no HPD record for.
   *
   * building_metrics exists only where HPD registration does, so a lot that
   * appears in PLUTO and nowhere else arrives here with metrics === null and
   * used to introduce itself as "Brooklyn, block 2521 lot 29". That is the
   * city's real identifier for it and it is still no use to somebody who typed
   * a street name.
   *
   * The same gap opens the other way: a few hundred buildings do have a
   * building_metrics row and no address on it. So the trigger is a missing
   * address, not a missing row.
   *
   * Fetched only on that path rather than added to the batch above: it is a
   * primary key lookup, and paying for it on every report to serve the small
   * minority of lots that need it is the wrong trade.
   */
  const lot = (metrics?.address && metrics.lat !== null && metrics.lon !== null)
    ? null
    : (await query<{
        address: string | null; lat: string | null; lon: string | null;
        unitsres: number | null; bldgclass: string | null;
      }>(
        `SELECT address, lat, lon, unitsres, bldgclass FROM aptscore.pluto WHERE bbl = $1`,
        [bbl],
      ).catch(() => []))[0] ?? null;

  /*
   * A LOT THAT IS NOT HOUSING.
   *
   * Someone searched 40 Yukon Avenue, Staten Island and got "we have no record
   * for this building -- common for small buildings". Every part of that was
   * wrong. We hold the lot: PLUTO has it as building class T9 with zero
   * residential units. It is not a small building the city has overlooked, it
   * is not housing at all, and saying otherwise is a confident wrong answer on
   * a page whose entire value is being right about the record.
   *
   * Distinguishing this costs one column and turns a dead end into an answer.
   */
  if (lot && lot.unitsres === 0) {
    notices.push({
      code: 'LOT_NOT_RESIDENTIAL',
      severity: 'warning',
      message:
        'The city records this tax lot as having no residential units'
        + (lot.bldgclass ? ` (building class ${lot.bldgclass})` : '')
        + '. There is no housing record to report on, which is different from a '
        + 'building whose record happens to be clean.',
    });
  }

  // A shared link carries only the BBL, so anything the caller did not supply
  // comes from our own record of the building, and then from the lot.
  const label = req.suggestion.label ?? metrics?.address ?? lot?.address ?? describeBbl(bbl);
  const lat = req.suggestion.lat ?? metrics?.lat ?? num(lot?.lat) ?? null;
  const lon = req.suggestion.lon ?? metrics?.lon ?? num(lot?.lon) ?? null;

  const location =
    lat !== null && lon !== null
      ? await nearbyLocation(lat, lon).catch(() => null)
      : null;

  const benchmarks = metrics
    ? await benchmarksFor(
        metrics.unitCountEffective,
        metrics.openViolationsB + metrics.openViolationsC,
        metrics.cureRate,
      ).catch(() => null)
    : null;

  const all = violationRows.map((r) => toViolation(r));
  const unitViolations = unit ? all.filter((v) => matchesUnit(v.apartment, unit)) : [];
  if (unit && unitViolations.length === 0) {
    notices.push({
      code: "UNIT_NOT_MATCHED",
      severity: "info",
      message:
        `No violations are recorded against apartment ${unit}. Violations ` +
        `filed for the building as a whole are listed below.`,
    });
  }

  // A deployment running a partial dataset must say so. Otherwise a building we
  // simply did not load looks identical to one the city has no record of, and
  // "we could not find it at all" quietly becomes a false statement about the
  // city's records rather than a true one about ours.
  if (process.env.APTSCORE_COVERAGE_NOTE) {
    notices.push({
      code: "PARTIAL_COVERAGE",
      severity: "warning",
      message: process.env.APTSCORE_COVERAGE_NOTE,
    });
  }

  // This notice used to fire unconditionally, because the code existed before
  // the data did. It now fires only where it is true.
  if (metrics && metrics.complaints3yr === null) {
    notices.push({
      code: "COMPLAINTS_NOT_LOADED",
      severity: "info",
      message:
        "Tenant complaints to HPD are not loaded for this building. " +
        "Their absence here does not mean none were filed.",
    });
  }
  for (const s of sources) {
    const budget = FRESHNESS_BUDGET_DAYS[s.dataset] ?? DEFAULT_FRESHNESS_BUDGET_DAYS;
    if (s.dataAsOf === null) {
      // We loaded it but could not establish when the city published it.
      // Say so rather than implying it is current.
      notices.push({
        code: "STALE_DATA",
        severity: "info",
        message:
          `We could not determine when the city last published ${s.dataset}, ` +
          `so we cannot tell you how current it is.`,
      });
    } else if (daysSince(s.dataAsOf) > budget) {
      const days = Math.floor(daysSince(s.dataAsOf));
      notices.push({
        code: "STALE_DATA",
        severity: "warning",
        message:
          `${s.dataset} was last published by the city on ${s.dataAsOf}, ` +
          `${days} days ago. Anything filed since then is not in this report.`,
      });
    }
  }

  const score = metrics
    ? scoreBuilding(
        {
          metrics: {
            bbl,
            // The corrected count, not PLUTO's raw one. Dividing by a wrong
            // denominator does not fail loudly, it fails confidently: one
            // building's 60 violations over 1,169 apartments were being scored
            // as 60 over 3. See db/migrations/015.
            unitCount: metrics.unitCountEffective,
            inHpdRegistration: metrics.inHpdRegistration,
            inPluto: metrics.inPluto,
          },
          violations: all
            .filter((v): v is ViolationRecord & { issuedDate: string } => !!v.issuedDate)
            .map<ScoredViolation>((v) => ({
              violationId: v.violationId,
              category: v.category,
              violationClass: v.violationClass,
              outcome: v.outcome,
              issuedDate: v.issuedDate,
              apartment: v.apartment,
              description: v.description,
            })),
          asOf: new Date().toISOString().slice(0, 10),
        },
        { buildingCondition: 1 },
      )
    : null;

  // The scorer is pure and knows nothing of other buildings, so the percentile
  // -- which is inherently comparative -- is attached here from the precomputed
  // neighbourhood ranking. Both measure the same weighted load; scripts/
  // verify-scoring-parity.mjs asserts SQL and TypeScript agree on it.
  if (score && metrics?.worseThanPctNta !== null && metrics?.worseThanPctNta !== undefined) {
    score.subScores.buildingCondition.percentile = metrics.worseThanPctNta;
  }

  const report: Report = {
    address: {
      label,
      bbl,
      bin: req.suggestion.bin ?? null,
      lat,
      lon,
      // Only when the lot supplied it: a searched label or an HPD address is
      // the building's own, and needs no qualifying.
      ...(!req.suggestion.label && !metrics?.address && lot?.address
        ? { fromLot: true }
        : {}),
    },
    unit,
    metrics,
    score,
    openHazardous: summarizeOpenHazardous(all, totalOnFile > all.length),
    trend: summarizeTrend(trendRows.map((r) => ({
      year: r.yr,
      issued: r.issued,
      assessable: r.assessable,
      onTime: r.on_time,
      stillOpen: r.still_open,
    }))),
    violations: {
      unit: unitViolations,
      building: unit ? all.filter((v) => !matchesUnit(v.apartment, unit)) : all,
      totalOnFile,
      truncated: totalOnFile > all.length,
    },
    location,
    landlord,
    rentStabilization: stabilization,
    benchmarks,
    dataQuality: notices,
    sources,
  };

  await cacheSet(key, report, CACHE_TTL_SECONDS);
  return report;
}

async function loadSources(): Promise<DatasetVersion[]> {
  const rows = await query<{
    dataset: string;
    source_url: string;
    row_count: string;
    loaded_at: Date;
    data_as_of: Date | null;
  }>(`SELECT dataset, source_url, row_count, loaded_at, data_as_of
        FROM aptscore.dataset_versions ORDER BY dataset`);
  return rows.map((r) => ({
    dataset: r.dataset,
    sourceUrl: r.source_url,
    rowCount: Number(r.row_count),
    loadedAt: r.loaded_at.toISOString(),
    dataAsOf: r.data_as_of ? r.data_as_of.toISOString().slice(0, 10) : null,
  }));
}

function daysSince(isoDate: string): number {
  return (Date.now() - Date.parse(isoDate)) / 86_400_000;
}

function toMetrics(r: MetricsRow, notices: DataQualityNotice[]): BuildingMetrics {
  if (!r.in_hpd_registration) {
    notices.push({
      code: "BUILDING_NOT_IN_HPD",
      severity: "warning",
      message:
        "This building has no current HPD registration on file. Small " +
        "buildings are not always required to register, so this is not " +
        "necessarily a problem -- but it does mean we cannot identify the owner.",
    });
  }
  if (!r.in_pluto) {
    notices.push({
      code: "BUILDING_NOT_IN_PLUTO",
      severity: "warning",
      message:
        "This lot is not in the city tax-lot dataset, so we have no " +
        "unit count, year built, or building class for it.",
    });
  }
  if (r.unit_count_corrected) {
    notices.push({
      code: 'UNIT_COUNT_CORRECTED', severity: 'info',
      message:
        `City tax records list ${r.unit_count_effective} rent-stabilized apartments here, more ` +
        `than the ${r.unit_count_res} the tax-lot file records in total. We use the larger ` +
        `figure, since a building cannot hold more regulated apartments than apartments.`,
    });
  }
  if (r.unit_count_effective === null || r.unit_count_effective === 0) {
    notices.push({
      code: "UNIT_COUNT_UNKNOWN",
      severity: "warning",
      message:
        "We do not have a residential unit count for this building, so " +
        "violation counts cannot be compared fairly against other buildings.",
    });
  }
  if ((r.building_count_on_lot ?? 0) > 1) {
    notices.push({
      code: "MULTIPLE_BUILDINGS_ON_LOT",
      severity: "warning",
      message:
        `City records place ${r.building_count_on_lot} buildings on this tax lot. ` +
        "Violations are filed against the lot, so some records below may " +
        "belong to a different building at this address.",
    });
  }

  // Suppress rather than publish a cure rate computed from a handful of records.
  const cureRateN = Number(r.cure_rate_n);
  const showCureRate = cureRateN >= SCORING_CONFIG.cureRateMinN;
  if (!showCureRate && cureRateN > 0) {
    notices.push({
      code: "CURE_RATE_SAMPLE_TOO_SMALL",
      severity: "info",
      message:
        `Too few closed violations (${cureRateN}) to report a meaningful ` +
        "repair rate for this building.",
    });
  }

  return {
    bbl: r.bbl,
    bin: r.bin,
    inPluto: r.in_pluto,
    inHpdRegistration: r.in_hpd_registration,
    buildingCountOnLot: r.building_count_on_lot,
    unitCountRes: r.unit_count_res,
    unitCountTotal: r.unit_count_total,
    unitCountEffective: r.unit_count_effective,
    dismissedViolations: r.dismissed_violations,
    complaints3yr: r.complaints_3yr,
    complaintsEmergency3yr: r.complaints_emergency_3yr,
    complaintsOpen: r.complaints_open,
    evictions3yr: r.evictions_3yr,
    evictionsTotal: r.evictions_total,
    lastEvictionDate: r.last_eviction_date
      ? r.last_eviction_date.toISOString().slice(0, 10)
      : null,
    unitCountCorrected: Boolean(r.unit_count_corrected),
    yearBuilt: r.year_built,
    buildingClass: r.building_class,
    numFloors: r.num_floors === null ? null : Number(r.num_floors),
    nta: r.nta,
    openViolationsA: Number(r.open_violations_a),
    openViolationsB: Number(r.open_violations_b),
    openViolationsC: Number(r.open_violations_c),
    totalViolations3yr: Number(r.total_violations_3yr),
    violationsPerUnitPerYear:
      r.violations_per_unit_per_year === null ? null : Number(r.violations_per_unit_per_year),
    cureRate: showCureRate && r.cure_rate !== null ? Number(r.cure_rate) : null,
    cureRateN,
    worseThanPctNta: r.worse_than_pct_nta === null ? null : Number(r.worse_than_pct_nta),
    ntaSampleSize: r.nta_sample_size === null ? null : Number(r.nta_sample_size),
    address: r.address,
    lat: r.lat === null ? null : Number(r.lat),
    lon: r.lon === null ? null : Number(r.lon),
    headOfficerName: r.head_officer_name,
    managingAgentName: r.managing_agent_name,
    registrationExpiry: r.registration_expiry
      ? r.registration_expiry.toISOString().slice(0, 10)
      : null,
    lastRefreshedAt: r.last_refreshed_at.toISOString(),
  };
}

function toViolation(r: ViolationRow): ViolationRecord {
  return {
    violationId: r.violationid,
    violationClass: r.violation_class,
    category: r.category,
    description: r.description ?? "",
    status: r.status ?? "",
    outcome: r.outcome,
    issuedDate: r.issued_date ? r.issued_date.toISOString().slice(0, 10) : "",
    correctByDate: r.deadline ? r.deadline.toISOString().slice(0, 10) : null,
    apartment: normalizeApartment(r.apartment),
    rentImpairing: r.rentimpairing,
    // The link is derived where it is rendered rather than carried here: the
    // URL is identical for nearly every row of a building, and repeating it
    // cost 40KB on a report with 658 violations.
    buildingId: r.buildingid ?? null,
  };
}
