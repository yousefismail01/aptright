/**
 * Types for the scoring engine.
 *
 * This package is pure: no DB, no network, no clock. `asOf` is passed in
 * rather than read from Date.now() so that scores are deterministic and
 * testable -- a recency-decayed score that changes between two calls in the
 * same request is a bug nobody can reproduce.
 */

export type ViolationCategory =
  | 'vacate' | 'lead' | 'heat' | 'gas' | 'safety' | 'mold' | 'electrical'
  | 'leak' | 'structural' | 'pests' | 'plumbing' | 'disrepair' | 'paint'
  | 'sanitation' | 'administrative' | 'other';

/**
 * HPD hazard class. A, B and C are the familiar three; `I` is a real fourth
 * that HPD Online displays alongside them and that appears on 804,224 rows in
 * the corpus -- 9.8% of it. Every Class I violation in the data predates 2012,
 * so the ten-year lookback currently filters them all out, but the type must
 * admit it: an unmodelled class is how a score turns into NaN.
 */
export type ViolationClass = 'A' | 'B' | 'C' | 'I';

/**
 * Cure outcome, decided upstream in SQL. The scorer does not re-derive it,
 * because the logic depends on HPD's status vocabulary that only the ETL sees.
 *
 * `dismissed` is its own outcome because HPD dismissals are 29% of all
 * violations (3.28M of 11.2M). A dismissal means the city withdrew the notice,
 * not that anyone repaired anything -- so it must neither count against the
 * building nor be credited to the landlord as a cure.
 */
export type ViolationOutcome = 'open' | 'closedLate' | 'closedOnTime' | 'dismissed';

export interface ScoredViolation {
  violationId: number;
  category: ViolationCategory;
  violationClass: ViolationClass;
  outcome: ViolationOutcome;
  /** ISO date (YYYY-MM-DD) the notice was issued. */
  issuedDate: string;
  /** Normalized apartment label, or null for building-wide violations. */
  apartment: string | null;
  description: string;
}

export interface BuildingMetricsInput {
  bbl: string;
  /** PLUTO residential unit count. null => we cannot normalize; see score.ts. */
  unitCount: number | null;
  inHpdRegistration: boolean;
  inPluto: boolean;
}

export interface ScoreInput {
  metrics: BuildingMetricsInput;
  /**
   * Raw violation rows. The weighting formula is per-violation, so aggregates
   * alone cannot produce this sub-score or name its top contributors.
   */
  violations: ScoredViolation[];
  /** ISO date the score is computed as of. */
  asOf: string;
}

export interface UserWeights {
  buildingCondition: number;
}

export interface Contributor {
  violationId: number;
  category: ViolationCategory;
  violationClass: ViolationClass;
  outcome: ViolationOutcome;
  issuedDate: string;
  description: string;
  /** This violation's share of total weighted load, 0-1. */
  share: number;
  weight: number;
}

export type UnscoreableReason =
  | 'UNIT_COUNT_UNKNOWN'
  | 'NOT_IN_HPD_REGISTRATION';

export type ScoreConfidence = 'high' | 'medium' | 'low' | 'none';

export interface SubScore {
  key: 'buildingCondition';
  /** 0-100, higher is better. null when the inputs cannot support a score. */
  value: number | null;
  /** P0 placeholder: percentile normalization lands with NTA buckets in P1. */
  percentile: number | null;
  unscoreableReason: UnscoreableReason | null;
  topContributors: Contributor[];
  weightedLoadPerUnitPerYear: number | null;
  violationsConsidered: number;
}

export interface ScoreResult {
  composite: number | null;
  subScores: { buildingCondition: SubScore };
  confidence: ScoreConfidence;
}
