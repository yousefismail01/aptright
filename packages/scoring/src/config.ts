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
   * prospective tenant would inherit.
   *
   * A VIOLATION FIXED ON TIME NOW COUNTS ZERO, and this was measured rather
   * than argued. scripts/backtest-score.mjs asked whether a building's record
   * predicts a new Class B or C violation in the following year, across five
   * out-of-time cohorts. With closedOnTime at 1.0 and a two-year half-life the
   * model scored 0.727 on held-out cohorts among buildings that already carry a
   * record -- worse than simply counting open hazardous violations per unit,
   * which managed 0.734. Discounting resolved history and shortening the memory
   * took it to 0.801.
   *
   * The reading is blunt: a violation the landlord fixed on time carries
   * essentially no information about what happens next. It is history, and this
   * number is a forecast.
   *
   * WHICH MOVES WHAT THE SCORE MEANS, so it is worth being explicit. The score
   * is now about the building's present condition and no longer a blended
   * verdict on the owner's behaviour. The owner's behaviour has not stopped
   * mattering and has not been hidden -- the cure rate, the direction of travel
   * and the portfolio record are their own sections of the report, and the
   * verdict now says so out loud when a clean building sits behind a landlord
   * with a poor record. Two claims stated separately beat one number that was
   * quietly both.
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
    closedLate: 0.25,
    closedOnTime: 0.0,
    dismissed: 0.0,
  } satisfies Record<ViolationOutcome, number>,

  /**
   * Exponential recency decay: weight halves every N years.
   *
   * MEASURED, NOT CHOSEN, as of the backtest. Two years was a reasonable guess
   * and it was too long: nine months predicts the next hazardous citation
   * substantially better, because what a stale record mostly carries is a
   * landlord who has already dealt with it.
   */
  recencyHalfLifeYears: 0.75,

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
   * RE-FITTED after the status multipliers and the half-life changed, and it
   * did not move: 5.193 recommended against 5.2 standing. Discounting resolved
   * history pushed load down, shortening the memory to nine months concentrated
   * what was left on recent open violations, and the two effects cancelled at
   * the median almost exactly. The share of buildings sitting at a perfect 100
   * went from 50.2% to 52.0%, which was the thing worth checking: a change that
   * flattened half the city onto one number would have been a worse score no
   * matter what its AUC said.
   *
   * AND NOTE WHAT loadCurveK CANNOT DO. The score is strictly decreasing in
   * load, so this constant cannot change which building ranks above which --
   * it has no effect on discrimination, on the percentile, or on the AUC the
   * backtest measures. It decides how the ranking reads on a 0-100 scale and
   * nothing else. Do not tune it expecting accuracy.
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
