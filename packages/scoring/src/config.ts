/**
 * Every scoring constant lives here. Nothing in score.ts hardcodes a number.
 */
import type { ViolationCategory, ViolationClass, ViolationOutcome } from './types.js';

export const SCORING_CONFIG = {
  /**
   * Category base weights. This table is the whole reason the model works.
   *
   * The category list is fitted to the corpus, not invented: an initial
   * seven-category cut classified only 47.8% of 11.2M real violations, leaving
   * everything else at 'other'. The categories below reach 92.6%. See
   * db/migrations/002 for the measurement and the ordering constraints.
   *
   * READ BEFORE CHANGING -- LOCAL LAW 55:
   * All pest violations are Class C (immediately hazardous) by statute. If you
   * weight by class alone, a single mouse sighting scores identical to no heat
   * in January, and pest citations are common enough that they will swamp every
   * other signal in the corpus. The low `pests` base weight (5) exists
   * specifically to counteract the high `class_mult` those violations are
   * guaranteed to receive. Do not "simplify" this to a class-only model, and do
   * not raise `pests` toward `heat` without re-checking the score distribution.
   *
   * Mold has the same shape of problem in reverse: it escalates A -> B -> C
   * either by physical severity OR by the owner failing to file a certification.
   * A Class C mold violation therefore sometimes means "large infestation" and
   * sometimes means "paperwork was ignored". We cannot distinguish them from the
   * record, so mold sits mid-table rather than at the top.
   */
  base: {
    vacate: 20,         // HPD ordered the unit vacated; nothing outranks this
    lead: 15,
    heat: 12,
    gas: 12,
    safety: 10,         // detectors, window guards, self-closing doors, egress
    mold: 10,
    electrical: 9,
    leak: 8,
    structural: 8,
    pests: 5,
    plumbing: 5,
    disrepair: 4,       // HPD's generic 27-2005 repair citation
    paint: 3,
    sanitation: 3,
    other: 2,           // matched no rule: a genuine unknown
    administrative: 1,  // paperwork and signage; says nothing about habitability
  } satisfies Record<ViolationCategory, number>,

  /**
   * HPD hazard class. A: non-hazardous, B: hazardous, C: immediately hazardous.
   *
   * `I` is HPD's fourth class, shown on HPD Online next to the other three and
   * covering 9.8% of the corpus. It is used for things as trivial as a missing
   * registration statement and as grave as an order vacating the apartments,
   * so the class itself carries almost no severity information -- the category
   * weight is what separates those cases, exactly as it does for pests. Hence
   * a neutral 1.0: present in the model, deciding nothing on its own.
   *
   * Its real purpose here is to exist at all. Before it did,
   * classMult['I'] was undefined, every arithmetic operation downstream
   * produced NaN, and one such violation silently voided a building's entire
   * score.
   */
  classMult: { A: 1.0, B: 2.5, C: 4.0, I: 1.0 } satisfies Record<ViolationClass, number>,

  /**
   * An open violation counts triple: it is a present-tense condition the
   * prospective tenant would inherit. Closed-late signals a landlord who fixes
   * things only under pressure; closed-on-time is the baseline.
   *
   * `dismissed` is 0 by design, not by oversight. HPD dismisses 29% of all
   * violations (3.28M of 11.2M in the 2026-08 data) -- the notice was withdrawn,
   * typically because it was issued in error or superseded. Scoring a building
   * down for a violation the city itself took back would be both wrong and
   * exactly the kind of unfair claim about a named business this product
   * refuses to make. Dismissed violations still appear in the report with their
   * real HPD status; they just do not move the number.
   */
  statusMult: {
    open: 3.0,
    closedLate: 1.5,
    closedOnTime: 1.0,
    dismissed: 0.0,
  } satisfies Record<ViolationOutcome, number>,

  /** Exponential recency decay: weight halves every N years. */
  recencyHalfLifeYears: 2.0,

  /** Violations older than this are dropped entirely rather than decayed to dust. */
  lookbackYears: 10,

  /**
   * Maps weighted violation load (per residential unit per year) onto 0-100:
   *
   *     score = 100 * (1 + load) ^ (-1 / loadCurveK)
   *
   * WHY A LOG CURVE AND NOT exp(-load / scale):
   * Violation load across NYC is extremely long-tailed. Measured over 4,000
   * real buildings (scripts/calibrate.mjs, 2026-08-20):
   *
   *     p10  0.00   p25  0.34   p50  3.48
   *     p75 10.42   p90 35.47   p99 182.68
   *
   * A plain exponential fitted to put the median at 75 maps p90 to 5 and p99
   * to 0 -- the worst 10% of buildings in the city all collapse onto the same
   * couple of points, which is exactly where a renter most needs the score to
   * discriminate. The log form spreads that tail: p50 75, p75 63, p90 50,
   * p99 37, while still separating the clean end (p25 95, p10 100).
   *
   * CALIBRATION: loadCurveK is fitted, not chosen. Re-run scripts/calibrate.mjs
   * after any change to the base weights or the category rules -- both move the
   * load distribution, and a stale constant produces scores that look
   * authoritative and mean nothing.
   *
   * KNOWN LIMITATION: this is an absolute curve. The plan calls for percentile
   * scoring within NTA, which is strictly better and arrives in P1 -- "worse
   * than 88% of buildings in Bed-Stuy" is meaningful to a renter in a way that
   * "43 out of 100" is not.
   */
  loadCurveK: 5.2,

  /**
   * Minimum determinable-outcome sample before a cure rate may be shown.
   * "This landlord cures 33% of violations" from a sample of 3 is noise
   * published as a finding about a named business.
   */
  cureRateMinN: 10,

  /**
   * Floor on the per-unit denominator. Without it, a 1-unit building divides by
   * 1 and any violation at all craters the score.
   */
  minUnitsForNormalization: 3,
} as const;

export type ScoringConfig = typeof SCORING_CONFIG;
