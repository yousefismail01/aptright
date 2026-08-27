export { normalizeApartment, matchesUnit } from './apartment.js';
import { z } from 'zod';
import type { ScoreResult } from '@aptright/scoring';

/* -------------------------------------------------------------------------
 * Geocoding
 *
 * NOTE ON THE GEOSEARCH API: BBL/BIN live at properties.addendum.pad.{bbl,bin}
 * -- NOT properties.pad_bbl. Critically, the /v2/autocomplete response ALREADY
 * carries the addendum, so we take the BBL directly off the suggestion the user
 * selected. We deliberately do NOT re-resolve via /v2/search: searching by
 * display label is a lossy round-trip ("2442 GARAGE BEDFORD AVENUE" and "2442
 * BEDFORD AVENUE" are distinct PAD records) and would reintroduce exactly the
 * wrong-building failure this design exists to prevent.
 * ---------------------------------------------------------------------- */

export const AddressSuggestion = z.object({
  /** Pelias gid, e.g. "nycpad:venue:7972". Our stable handle for the record. */
  gid: z.string().min(1).max(120).optional(),
  /**
   * Optional because a BBL is enough. Reports reached by a shared link carry
   * only the BBL, and the label and coordinates are filled in from our own
   * records, which is what lets a report URL be short enough to paste.
   */
  label: z.string().min(1).max(200).optional(),
  bbl: z.string().regex(/^\d{10}$/, 'BBL must be 10 digits'),
  bin: z.string().regex(/^\d{6,7}$/).nullish(),
  borough: z.string().max(60).nullish(),
  neighbourhood: z.string().max(120).nullish(),
  postalcode: z.string().max(12).nullish(),
  lat: z.number().finite().min(-90).max(90).optional(),
  lon: z.number().finite().min(-180).max(180).optional(),
});
export type AddressSuggestion = z.infer<typeof AddressSuggestion>;

export const AutocompleteResponse = z.object({
  suggestions: z.array(AddressSuggestion),
  /** Served from our own cache because the city's address service was down. */
  stale: z.boolean().optional(),
});
export type AutocompleteResponse = z.infer<typeof AutocompleteResponse>;

/* -------------------------------------------------------------------------
 * Data quality
 *
 * These are first-class response fields, not UI garnish. The type system is
 * how we keep the promise that a building missing from HPD renders as "not
 * found in HPD records" rather than as a clean building.
 * ---------------------------------------------------------------------- */

export const DataQualityCode = z.enum([
  'BUILDING_NOT_IN_HPD',        // legitimate and common: small buildings need not register
  'BUILDING_NOT_IN_PLUTO',      // rarer; usually a very new lot or a data lag
  'UNIT_COUNT_UNKNOWN',         // cannot normalize per unit => cannot score
  'MULTIPLE_BUILDINGS_ON_LOT',  // BBL-level counts may describe a different structure
  'CURE_RATE_SAMPLE_TOO_SMALL', // denominator below SCORING_CONFIG.cureRateMinN
  'COMPLAINTS_NOT_LOADED',      // no complaint rows for this building; absence != zero
  // PLUTO holds the lot and records zero residential units on it. Distinct from
  // BUILDING_NOT_IN_PLUTO, which means we could not find the lot at all: this
  // one means we found it and it is not housing.
  'LOT_NOT_RESIDENTIAL',
  'UNIT_NOT_MATCHED',           // a unit was supplied but matched no violation record
  'STALE_DATA',                 // underlying dataset older than the freshness budget
  'PARTIAL_COVERAGE',           // this deployment carries a subset of the city
  'UNIT_COUNT_CORRECTED',       // PLUTO's apartment count was contradicted and replaced
]);
export type DataQualityCode = z.infer<typeof DataQualityCode>;

export const DataQualityNotice = z.object({
  code: DataQualityCode,
  severity: z.enum(['info', 'warning']),
  /** Plain-English text shown to the user verbatim. No jargon. */
  message: z.string(),
});
export type DataQualityNotice = z.infer<typeof DataQualityNotice>;

/* ---------------------------------------------------------------------- */

export const ViolationRecord = z.object({
  violationId: z.number().int(),
  // HPD issues four classes, not three. Class I covers both administrative
  // failures and vacate orders, which is why the scorer moderates it by
  // category rather than by class alone. It is 805,031 rows in the corpus, so
  // a schema that admits only A/B/C rejects real records; the scoring package
  // has always modelled it and this contract was the one that had not caught up.
  violationClass: z.enum(['A', 'B', 'C', 'I']),
  category: z.enum([
    'vacate', 'lead', 'heat', 'gas', 'safety', 'mold', 'electrical', 'leak',
    'structural', 'pests', 'plumbing', 'disrepair', 'paint', 'sanitation',
    'administrative', 'other',
  ]),
  description: z.string(),
  /** Raw HPD status text, shown as-is. We report the record, not a conclusion. */
  status: z.string(),
  outcome: z.enum(['open', 'closedLate', 'closedOnTime']),
  issuedDate: z.string(),
  correctByDate: z.string().nullable(),
  /** Normalized apartment label ("4A"); null for building-wide violations. */
  apartment: z.string().nullable(),
  rentImpairing: z.boolean().nullable(),
  /**
   * HPD's own BuildingID, from which the source link is derived.
   *
   * This carried the full URL until it did not pay for itself: the string is
   * the same for nearly every row of a building, so a report with 658
   * violations shipped 40KB of one repeated URL. The id is six digits and the
   * link is rebuilt where it is rendered. Null when HPD recorded no BuildingID,
   * in which case the violation id addresses the open-data record instead.
   *
   * Every row is still traceable; the address is just computed rather than
   * carried. 3,672 lots hold more than one BuildingID, so this stays per
   * violation rather than moving to the report.
   */
  buildingId: z.number().int().nullable(),
});
export type ViolationRecord = z.infer<typeof ViolationRecord>;

/**
 * Everything the summary panels need, computed once on the server.
 *
 * WHY THIS EXISTS. RedFlags, the verdict and the compare table all derived
 * about a dozen numbers by iterating the full violation list. That meant
 * shipping every violation to the browser to render a headline: 357KB of a
 * 367KB report, for 658 records sitting inside a collapsed panel that most
 * readers never open. The visible markup was 17KB.
 *
 * These aggregates are a few hundred bytes and say the same things, so the
 * violation list itself can be fetched only when somebody asks to see it.
 */
export const OpenHazardousSummary = z.object({
  /** Open Class B and C only, matching the headline count. */
  count: z.number(),
  /** Open B/C by category, largest first. */
  byCategory: z.array(z.object({ category: z.string(), n: z.number() })),
  oldestIssuedDate: z.string().nullable(),
  /** Past the correction deadline HPD set. */
  overdue: z.number(),
  overdueMedianDays: z.number().nullable(),
  /** True when the rows were capped, so the breakdown is of a subset. */
  truncated: z.boolean(),
  /** The single most severe open violation, for the verdict sentence. */
  worst: z.object({
    category: z.string(),
    violationClass: z.string(),
    issuedDate: z.string(),
  }).nullable(),
});
export type OpenHazardousSummary = z.infer<typeof OpenHazardousSummary>;

/**
 * Whether a building is getting better or worse, year by year.
 *
 * WHY THE RATE AND NOT THE COUNT. Violations issued per year is the obvious
 * trend line and it is close to useless on its own, because it measures how
 * often an inspector turned up as much as how the building was kept. A count
 * that halves can mean repairs or it can mean nobody came.
 *
 * The share corrected inside the city's own deadline is a rate, so inspection
 * volume divides out of it. A landlord who fixed 85% on time and now fixes 0%
 * has changed, and no amount of inspection scheduling explains that away. Real
 * buildings in this dataset move that far in both directions.
 *
 * The current year is excluded entirely. In August a partial year reads as a
 * collapse in violations and a plunge in the fixed rate, because recent
 * citations have not reached their deadlines yet.
 */
export const TrendYear = z.object({
  year: z.number().int(),
  /** Violations issued that year. Context, not the signal: see above. */
  issued: z.number(),
  /** Those whose correction deadline has passed and were not withdrawn. */
  assessable: z.number(),
  /** Of the assessable ones, how many were corrected in time. */
  onTime: z.number(),
  /** Still open today, whichever year they were issued in. */
  stillOpen: z.number(),
});
export type TrendYear = z.infer<typeof TrendYear>;

export const Trend = z.object({
  years: z.array(TrendYear),
  /**
   * `unknown` when either window holds too few assessable violations to say
   * anything. Saying "stable" off four records would be inventing a finding.
   */
  direction: z.enum(['improving', 'worsening', 'steady', 'unknown']),
  /** Share fixed on time across the two most recent complete years. */
  recentRate: z.number().nullable(),
  /** The same across the years before those. */
  priorRate: z.number().nullable(),
  /** Percentage points of change, positive meaning more get fixed in time. */
  changePoints: z.number().nullable(),
});
export type Trend = z.infer<typeof Trend>;

export const DatasetVersion = z.object({
  dataset: z.string(),
  sourceUrl: z.string(),
  rowCount: z.number(),
  loadedAt: z.string(),
  dataAsOf: z.string().nullable(),
});
export type DatasetVersion = z.infer<typeof DatasetVersion>;

export const BuildingMetrics = z.object({
  bbl: z.string(),
  bin: z.string().nullable(),
  inPluto: z.boolean(),
  inHpdRegistration: z.boolean(),
  buildingCountOnLot: z.number().nullable(),
  unitCountRes: z.number().nullable(),
  unitCountTotal: z.number().nullable(),
  /**
   * The apartment count every per-unit figure is divided by. Equals
   * unitCountRes unless PLUTO's figure was contradicted by the city's own
   * stabilized-unit count, in which case the larger is used. See migration 015.
   */
  unitCountEffective: z.number().nullable(),
  unitCountCorrected: z.boolean(),
  yearBuilt: z.number().nullable(),
  buildingClass: z.string().nullable(),
  numFloors: z.number().nullable(),
  nta: z.string().nullable(),
  openViolationsA: z.number(),
  openViolationsB: z.number(),
  openViolationsC: z.number(),
  totalViolations3yr: z.number(),
  violationsPerUnitPerYear: z.number().nullable(),
  /** null when cureRateN < SCORING_CONFIG.cureRateMinN -- suppressed, not zero. */
  cureRate: z.number().nullable(),
  cureRateN: z.number(),
  /**
   * Violations the city withdrew. Counted rather than listed: they score zero,
   * are excluded from the repair rate on both sides, and shown in a table they
   * read as repairs the landlord made, which is the opposite of what happened.
   */
  dismissedViolations: z.number().nullable(),
  /** Share of comparable buildings in the same NTA with a lighter record. */
  worseThanPctNta: z.number().nullable(),
  ntaSampleSize: z.number().nullable(),

  /**
   * What tenants reported, as opposed to what an inspector later confirmed.
   * The ratio between these and the violation counts is the finding: many
   * complaints and few violations means either nobody came out, or the
   * condition was corrected before anyone did.
   */
  complaints3yr: z.number().nullable(),
  complaintsEmergency3yr: z.number().nullable(),
  complaintsOpen: z.number().nullable(),

  /**
   * Marshal-executed residential evictions. This is the only figure here about
   * how an owner treats people rather than how they treat a building.
   */
  evictions3yr: z.number().nullable(),
  evictionsTotal: z.number().nullable(),
  lastEvictionDate: z.string().nullable(),
  /** Street address from HPD registration, used where no label was supplied. */
  address: z.string().nullable(),
  lat: z.number().nullable(),
  lon: z.number().nullable(),
  headOfficerName: z.string().nullable(),
  managingAgentName: z.string().nullable(),
  registrationExpiry: z.string().nullable(),
  lastRefreshedAt: z.string(),
});
export type BuildingMetrics = z.infer<typeof BuildingMetrics>;

/* -------------------------------------------------------------------------
 * Report request / response
 * ---------------------------------------------------------------------- */

export const ReportRequest = z.object({
  /**
   * The address the user picked. Only the identifying fields are required --
   * BBL, label and coordinates -- so a report can be reconstructed from a
   * shareable URL. Free text is still never accepted: a BBL is the city's own
   * verified lot identifier, and everything we report is keyed on it.
   */
  suggestion: AddressSuggestion,
  unit: z.string().trim().max(16).optional(),
  askingRent: z.number().int().positive().max(100_000).optional(),
  bedrooms: z.number().int().min(0).max(10).optional(),
});
export type ReportRequest = z.infer<typeof ReportRequest>;

export interface NearbyStation {
  stopName: string;
  routes: string[];
  distanceM: number;
  /** Estimated from straight-line distance with a grid detour factor -- not a route. */
  walkMinutes: number;
  hasElevatorEntrance: boolean;
}

export interface NearbyPark {
  name: string;
  acres: number | null;
  category: string | null;
  distanceM: number;
  walkMinutes: number;
  adjacent: boolean;
}

export interface PortfolioBuilding {
  bbl: string;
  address: string | null;
  openHazardous: number;
  unitCountRes: number | null;
  worseThanPctNta: number | null;
}

/**
 * Buildings whose HPD filings name the same Head Officer.
 *
 * Deliberately phrased as "filings name this person", not "this person owns".
 * The grouping matches on name alone, so it both over- and under-merges; see
 * db/migrations/011.
 */
export interface LandlordPortfolio {
  headOfficerName: string;
  buildingCount: number;
  totalUnits: number | null;
  openHazardous: number;
  cureRate: number | null;
  cureRateN: number;
  violationsPerUnitPerYear: number | null;
  /** A few of the heaviest records in the portfolio, for context. */
  notableBuildings: PortfolioBuilding[];
}

export interface StabilizationReason {
  tone: 'positive' | 'neutral' | 'negative' | 'warning';
  text: string;
}

/**
 * Building-level rent stabilization evidence. Never a claim about one
 * apartment: a building can hold stabilized and market-rate units at once, and
 * a unit's status depends on its own rent history.
 */
export interface RentStabilization {
  status: 'registered' | 'none_recorded' | 'likely' | 'possible' | 'unlikely' | 'unknown';
  latestUnits: number | null;
  latestYear: number | null;
  totalUnits: number | null;
  peakUnits: number | null;
  declineSincePeak: number | null;
  /** The DOF Statement of Account the figure was read from. */
  sourceUrl: string | null;
  reasons: StabilizationReason[];
  series: { year: number; units: number }[];
  buildingClass: string | null;
}

/**
 * What a comparable building looks like, so no figure stands alone.
 *
 * Absolute numbers mislead in both directions here. 43% of buildings fix zero
 * violations on time and the median is 2.9%, so a building at 8% is above
 * average even though 8% sounds appalling. Without the comparison the report
 * would paint an ordinary landlord as a bad one.
 */
export interface Benchmark {
  /** What a middle-of-the-pack building of this size looks like. */
  median: number;
  /** Where this building sits against its peers, 0 best to 100 worst. */
  worseThanPct: number | null;
  /** How many comparable buildings the median is drawn from. */
  sample: number;
}

export interface Benchmarks {
  openHazardous: Benchmark | null;
  cureRate: Benchmark | null;
  sizeBucketLabel: string;
}

export interface NearbyPlace {
  name: string;
  category: string;
  subtype: string | null;
  distanceM: number;
  walkMinutes: number;
}

export interface LocationContext {
  stations: NearbyStation[];
  parks: NearbyPark[];
  linesNearby: string[];
  schools: NearbyPlace[];
  colleges: NearbyPlace[];
  museums: NearbyPlace[];
  libraries: NearbyPlace[];
}

export interface Report {
  address: {
    label: string;
    bbl: string;
    bin: string | null;
    lat: number | null;
    lon: number | null;
    /**
     * True when the label is the tax lot's address from PLUTO rather than the
     * building's own from HPD registration, or the address the reader searched.
     *
     * One tax lot can carry several street addresses, so a reader who typed 40
     * Yukon Avenue and is shown 1 Scheffelin Avenue has not been sent to the
     * wrong place -- but nothing on the page said so, and it read exactly like
     * a lookup that had gone wrong. The page has to be able to name what it is
     * showing.
     */
    fromLot?: boolean;
  };
  unit: string | null;
  /** null when the BBL has no row in building_metrics at all. */
  metrics: BuildingMetrics | null;
  /** null when the inputs cannot support a score. Never defaulted to 100. */
  score: ScoreResult | null;
  /**
   * Aggregates for the summary panels, so they never need the list itself.
   * Always present; the arrays below may be empty on a server render.
   */
  openHazardous: OpenHazardousSummary;
  /** Direction of travel, from the yearly on-time correction rate. */
  trend: Trend;
  violations: {
    /**
     * Violations matched to the supplied unit. Empty when no unit was given.
     *
     * EMPTY ON A SERVER RENDER. The table that shows these is collapsed by
     * default, so the page fetches them only when a reader opens it. Anything
     * needing totals reads `openHazardous` or `metrics` instead.
     */
    unit: ViolationRecord[];
    building: ViolationRecord[];
    /**
     * Every violation on file for this building, which can exceed the number
     * returned: the list is capped for page weight. 93 buildings exceed the
     * cap, one by nearly fivefold, and showing the returned count as if it
     * were the total understates those buildings' records.
     */
    totalOnFile: number;
    truncated: boolean;
  };
  /**
   * Transit and parks near the address. Presented as facts, not folded into
   * the score: a commute that suits one renter is wrong for another, and
   * weighting that properly needs the preferences survey.
   */
  location: LocationContext | null;
  /** null when HPD names no head officer, or names one for this building only. */
  landlord: LandlordPortfolio | null;
  rentStabilization: RentStabilization | null;
  benchmarks: Benchmarks | null;
  dataQuality: DataQualityNotice[];
  sources: DatasetVersion[];
}

/** Hard failures. Anything recoverable becomes a DataQualityNotice instead. */
export const ReportErrorCode = z.enum([
  'INVALID_SUGGESTION',   // payload failed validation / no BBL on the record
  'UPSTREAM_UNAVAILABLE', // GeoSearch down
  'RATE_LIMITED',         // per-IP limit exceeded; carries a retry hint
  'INTERNAL',             // deliberately opaque; the real cause is server-side
]);
export type ReportErrorCode = z.infer<typeof ReportErrorCode>;

export type ReportResponse =
  | { ok: true; report: Report }
  | { ok: false; error: { code: ReportErrorCode; message: string } };
