import { SCORING_CONFIG, type ScoringConfig } from './config.js';
import type {
  Contributor, ScoreInput, ScoreResult, ScoredViolation,
  SubScore, UserWeights, ScoreConfidence,
} from './types.js';

const MS_PER_YEAR = 365.2425 * 24 * 60 * 60 * 1000;

function ageInYears(issuedDate: string, asOf: string): number {
  const issued = Date.parse(issuedDate);
  const now = Date.parse(asOf);
  if (Number.isNaN(issued) || Number.isNaN(now)) return Number.NaN;
  // Clamp: a future-dated notice (data entry error, or a file cut mid-update)
  // should decay as "today", never amplify past 1.0.
  return Math.max(0, (now - issued) / MS_PER_YEAR);
}

/** weight(v) = base[category] x class_mult[class] x recency(v) x status_mult(v) */
export function violationWeight(
  v: ScoredViolation,
  asOf: string,
  config: ScoringConfig = SCORING_CONFIG,
): number {
  const age = ageInYears(v.issuedDate, asOf);
  if (Number.isNaN(age)) return 0;
  const recency = Math.pow(0.5, age / config.recencyHalfLifeYears);

  // Unknown categories, classes and outcomes fall back to a neutral weight
  // rather than producing undefined. A single unmodelled value used to turn the
  // multiplication into NaN, which then propagated through the sum, the load
  // and the score -- so the building came back unscored with no indication that
  // anything had gone wrong. Failing to a defensible number and staying
  // scoreable is the right trade; the corpus is the city's, and it can add a
  // value we have never seen at any time.
  const base = config.base[v.category] ?? config.base.other;
  const classMult = config.classMult[v.violationClass] ?? 1;
  const statusMult = config.statusMult[v.outcome] ?? 1;

  const weight = base * classMult * recency * statusMult;
  return Number.isFinite(weight) ? weight : 0;
}

function buildingCondition(
  input: ScoreInput,
  config: ScoringConfig,
): SubScore {
  const { metrics, violations, asOf } = input;

  const considered = violations.filter(
    (v) => ageInYears(v.issuedDate, asOf) <= config.lookbackYears,
  );

  const empty = {
    key: 'buildingCondition' as const,
    percentile: null,
    topContributors: [] as Contributor[],
    violationsConsidered: considered.length,
  };

  // A building absent from HPD registration has not been scored well -- it has
  // not been scored at all. Returning 100 here would be the single most
  // misleading thing this product could do, so we refuse instead.
  if (!metrics.inHpdRegistration && considered.length === 0) {
    return {
      ...empty,
      value: null,
      unscoreableReason: 'NOT_IN_HPD_REGISTRATION',
      weightedLoadPerUnitPerYear: null,
    };
  }

  // Without a unit count we cannot normalize, and un-normalized violation
  // counts punish large buildings for being large. Refuse rather than mislead.
  if (metrics.unitCount === null) {
    return {
      ...empty,
      value: null,
      unscoreableReason: 'UNIT_COUNT_UNKNOWN',
      weightedLoadPerUnitPerYear: null,
    };
  }

  const weighted = considered.map((v) => ({ v, weight: violationWeight(v, asOf, config) }));
  const totalWeight = weighted.reduce((sum, w) => sum + w.weight, 0);

  const denomUnits = Math.max(metrics.unitCount, config.minUnitsForNormalization);
  // Recency decay already discounts old violations, so the effective window is
  // the decay integral, not the raw lookback. Dividing by lookbackYears would
  // double-count the discount and flatten every building toward 100.
  const effectiveYears = config.recencyHalfLifeYears / Math.LN2;
  const loadPerUnitPerYear = totalWeight / denomUnits / effectiveYears;

  // score = 100 * (1 + load) ^ (-1 / k). See SCORING_CONFIG.loadCurveK for why
  // this is a log curve rather than a plain exponential.
  const value = Math.round(100 * Math.pow(1 + loadPerUnitPerYear, -1 / config.loadCurveK));

  const topContributors: Contributor[] = weighted
    .filter((w) => w.weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 5)
    .map(({ v, weight }) => ({
      violationId: v.violationId,
      category: v.category,
      violationClass: v.violationClass,
      outcome: v.outcome,
      issuedDate: v.issuedDate,
      description: v.description,
      weight,
      share: totalWeight > 0 ? weight / totalWeight : 0,
    }));

  return {
    ...empty,
    value,
    unscoreableReason: null,
    weightedLoadPerUnitPerYear: loadPerUnitPerYear,
    topContributors,
  };
}

function confidenceOf(input: ScoreInput, sub: SubScore): ScoreConfidence {
  if (sub.value === null) return 'none';
  if (!input.metrics.inPluto) return 'low';
  if (!input.metrics.inHpdRegistration) return 'low';
  // Few records is not the same as a clean building; say so.
  if (sub.violationsConsidered < 5) return 'medium';
  return 'high';
}

export function scoreBuilding(
  input: ScoreInput,
  weights: UserWeights,
  config: ScoringConfig = SCORING_CONFIG,
): ScoreResult {
  const sub = buildingCondition(input, config);

  // P0 has exactly one sub-score, so the composite is that score or nothing.
  // Renormalization across present sub-scores arrives with P1/P2.
  const composite =
    sub.value === null ? null : Math.round(sub.value * (weights.buildingCondition || 1));

  return {
    composite: composite === null ? null : Math.min(100, Math.max(0, composite)),
    subScores: { buildingCondition: sub },
    confidence: confidenceOf(input, sub),
  };
}
