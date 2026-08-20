import { describe, it, expect } from 'vitest';
import { scoreBuilding, violationWeight, SCORING_CONFIG } from '../src/index.js';
import type { ScoredViolation, ScoreInput, BuildingMetricsInput } from '../src/types.js';

const ASOF = '2026-08-19';
const WEIGHTS = { buildingCondition: 1 };

function v(over: Partial<ScoredViolation> = {}): ScoredViolation {
  return {
    violationId: 1,
    category: 'other',
    violationClass: 'A',
    outcome: 'closedOnTime',
    issuedDate: ASOF,
    apartment: null,
    description: 'test',
    ...over,
  };
}

function metrics(over: Partial<BuildingMetricsInput> = {}): BuildingMetricsInput {
  return { bbl: '1001007501', unitCount: 20, inHpdRegistration: true, inPluto: true, ...over };
}

function input(violations: ScoredViolation[], m = metrics()): ScoreInput {
  return { metrics: m, violations, asOf: ASOF };
}

describe('violationWeight', () => {
  it('multiplies base x class x recency x status', () => {
    const w = violationWeight(
      v({ category: 'mold', violationClass: 'B', outcome: 'open', issuedDate: ASOF }),
      ASOF,
    );
    // 10 (mold) x 2.5 (B) x 1.0 (age 0) x 3.0 (open)
    expect(w).toBeCloseTo(75, 6);
  });

  it('halves weight after exactly one half-life', () => {
    const fresh = violationWeight(v({ issuedDate: ASOF }), ASOF);
    const twoYears = violationWeight(v({ issuedDate: '2024-08-19' }), ASOF);
    expect(twoYears / fresh).toBeCloseTo(0.5, 2);
  });

  it('does not amplify future-dated notices', () => {
    const future = violationWeight(v({ issuedDate: '2030-01-01' }), ASOF);
    const today = violationWeight(v({ issuedDate: ASOF }), ASOF);
    expect(future).toBeCloseTo(today, 6);
  });

  it('weights open violations 3x an on-time closure', () => {
    const open = violationWeight(v({ outcome: 'open' }), ASOF);
    const closed = violationWeight(v({ outcome: 'closedOnTime' }), ASOF);
    expect(open / closed).toBeCloseTo(3, 6);
  });
});

describe('Local Law 55 regression guard', () => {
  // All pest violations are Class C by statute. If someone "simplifies" the
  // model to weight by class alone, a mouse sighting becomes as severe as no
  // heat in January and this test fails. That is the entire point of it.
  it('scores a Class C pest violation below a Class C heat violation', () => {
    const pest = violationWeight(v({ category: 'pests', violationClass: 'C' }), ASOF);
    const heat = violationWeight(v({ category: 'heat', violationClass: 'C' }), ASOF);
    expect(pest).toBeLessThan(heat);
  });

  it('scores a Class C pest violation below a Class B lead violation', () => {
    const pest = violationWeight(v({ category: 'pests', violationClass: 'C' }), ASOF);
    const lead = violationWeight(v({ category: 'lead', violationClass: 'B' }), ASOF);
    expect(pest).toBeLessThan(lead);
  });

  it('keeps pests among the lowest base weights', () => {
    const { base } = SCORING_CONFIG;
    expect(base.pests).toBeLessThan(base.mold);
    expect(base.pests).toBeLessThan(base.heat);
    expect(base.pests).toBeLessThan(base.lead);
  });
});

describe('scoreBuilding', () => {
  it('scores a building with no violations at 100', () => {
    const r = scoreBuilding(input([]), WEIGHTS);
    expect(r.subScores.buildingCondition.value).toBe(100);
  });

  it('is deterministic for a fixed asOf', () => {
    const i = input([v({ category: 'lead', violationClass: 'C', outcome: 'open' })]);
    expect(scoreBuilding(i, WEIGHTS)).toEqual(scoreBuilding(i, WEIGHTS));
  });

  it('refuses to score when the unit count is unknown', () => {
    const r = scoreBuilding(input([v()], metrics({ unitCount: null })), WEIGHTS);
    expect(r.subScores.buildingCondition.value).toBeNull();
    expect(r.subScores.buildingCondition.unscoreableReason).toBe('UNIT_COUNT_UNKNOWN');
    expect(r.confidence).toBe('none');
  });

  it('refuses to score an unregistered building with no records, rather than scoring it 100', () => {
    const r = scoreBuilding(input([], metrics({ inHpdRegistration: false })), WEIGHTS);
    expect(r.subScores.buildingCondition.value).toBeNull();
    expect(r.subScores.buildingCondition.unscoreableReason).toBe('NOT_IN_HPD_REGISTRATION');
  });

  it('does not let a large building be punished for its size', () => {
    const mk = (units: number, n: number) =>
      scoreBuilding(
        input(
          Array.from({ length: n }, (_, i) => v({ violationId: i, outcome: 'open' })),
          metrics({ unitCount: units }),
        ),
        WEIGHTS,
      ).subScores.buildingCondition.value;
    // Same violations-per-unit ratio => same score.
    expect(mk(200, 100)).toBe(mk(20, 10));
  });

  it('drops violations older than the lookback window', () => {
    const old = v({ issuedDate: '2005-01-01', outcome: 'open', category: 'lead' });
    const r = scoreBuilding(input([old]), WEIGHTS);
    expect(r.subScores.buildingCondition.violationsConsidered).toBe(0);
    expect(r.subScores.buildingCondition.value).toBe(100);
  });

  it('returns at most 5 contributors, ranked by weight', () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      v({ violationId: i, category: i === 0 ? 'lead' : 'paint', violationClass: 'C', outcome: 'open' }),
    );
    const sub = scoreBuilding(input(many), WEIGHTS).subScores.buildingCondition;
    expect(sub.topContributors).toHaveLength(5);
    expect(sub.topContributors[0]!.violationId).toBe(0);
    const weights = sub.topContributors.map((c) => c.weight);
    expect([...weights].sort((a, b) => b - a)).toEqual(weights);
    expect(sub.topContributors.reduce((s, c) => s + c.share, 0)).toBeLessThanOrEqual(1.000001);
  });

  it('scores a badly maintained building well below a well maintained one', () => {
    const bad = Array.from({ length: 30 }, (_, i) =>
      v({ violationId: i, category: 'heat', violationClass: 'C', outcome: 'open' }),
    );
    const good = [v({ category: 'paint', violationClass: 'A', outcome: 'closedOnTime' })];
    const badScore = scoreBuilding(input(bad), WEIGHTS).subScores.buildingCondition.value!;
    const goodScore = scoreBuilding(input(good), WEIGHTS).subScores.buildingCondition.value!;
    // The gap matters more than the absolute value. On the fitted log curve a
    // building this bad lands around p95 of citywide violation load; the curve
    // deliberately does not floor it at 0, so that worse buildings still
    // separate from it. See SCORING_CONFIG.loadCurveK.
    expect(badScore).toBeLessThan(50);
    expect(goodScore - badScore).toBeGreaterThan(40);
  });

  it('reports medium confidence on a thin record', () => {
    const r = scoreBuilding(input([v()]), WEIGHTS);
    expect(r.confidence).toBe('medium');
  });
});

describe('category weighting beyond the pest trap', () => {
  it('ranks a vacate order above every other category', () => {
    const others = (['lead', 'heat', 'gas', 'safety', 'mold', 'electrical', 'leak',
      'structural', 'pests', 'plumbing', 'disrepair', 'paint', 'sanitation',
      'administrative', 'other'] as const)
      .map((category) => violationWeight(v({ category }), ASOF));
    const vacate = violationWeight(v({ category: 'vacate' }), ASOF);
    expect(Math.max(...others)).toBeLessThan(vacate);
  });

  it('scores registration paperwork below a genuine unknown', () => {
    // Administrative violations are the largest single bucket in the corpus
    // (845k rows). If they outweighed 'other', paperwork would crowd out
    // habitability signal in every large building.
    const admin = violationWeight(v({ category: 'administrative' }), ASOF);
    const other = violationWeight(v({ category: 'other' }), ASOF);
    expect(admin).toBeLessThan(other);
  });

  it('weights a missing smoke detector well above peeling paint', () => {
    const safety = violationWeight(v({ category: 'safety' }), ASOF);
    const paint = violationWeight(v({ category: 'paint' }), ASOF);
    expect(safety).toBeGreaterThan(paint * 2);
  });

  it('gives dismissed violations exactly zero weight', () => {
    // HPD dismissed 29% of all violations. Scoring a building down for a notice
    // the city itself withdrew would be wrong and unfair to publish.
    const dismissed = violationWeight(
      v({ category: 'lead', violationClass: 'C', outcome: 'dismissed' }), ASOF,
    );
    expect(dismissed).toBe(0);
  });

  it('does not let dismissed violations move a building score', () => {
    const dismissedOnly = Array.from({ length: 50 }, (_, i) =>
      v({ violationId: i, category: 'heat', violationClass: 'C', outcome: 'dismissed' }),
    );
    const r = scoreBuilding(input(dismissedOnly), WEIGHTS);
    expect(r.subScores.buildingCondition.value).toBe(100);
  });

  it('has a base weight for every category the classifier can emit', () => {
    // Guard against adding a rule in db/migrations/002 without adding its
    // weight here, which would make the score silently NaN.
    const categories = Object.keys(SCORING_CONFIG.base);
    for (const c of categories) {
      expect(Number.isFinite(SCORING_CONFIG.base[c as keyof typeof SCORING_CONFIG.base])).toBe(true);
    }
    expect(categories).toContain('vacate');
    expect(categories).toContain('administrative');
  });
});

describe('unmodelled values never void a score', () => {
  // HPD publishes a fourth hazard class, I, on 9.8% of the corpus. Before it
  // was modelled, classMult['I'] was undefined, the weight became NaN, and the
  // NaN propagated through the sum into the score -- so the building came back
  // unscored with nothing to indicate that anything had gone wrong. The city's
  // data can introduce a value we have not seen at any time; it must degrade,
  // not detonate.
  it('gives Class I a real weight', () => {
    expect(violationWeight(v({ violationClass: 'I' }), ASOF)).toBeGreaterThan(0);
  });

  it('never returns NaN for an unknown class, category or outcome', () => {
    const odd = [
      { violationClass: 'Z' as never },
      { category: 'not-a-category' as never },
      { outcome: 'not-an-outcome' as never },
    ];
    for (const o of odd) {
      const w = violationWeight(v(o), ASOF);
      expect(Number.isFinite(w)).toBe(true);
      expect(w).toBeGreaterThanOrEqual(0);
    }
  });

  it('still scores a building containing an unmodelled violation', () => {
    const r = scoreBuilding(
      input([
        v({ violationId: 1, category: 'heat', violationClass: 'C', outcome: 'open' }),
        v({ violationId: 2, violationClass: 'I' }),
        v({ violationId: 3, violationClass: 'Z' as never }),
      ]),
      WEIGHTS,
    );
    expect(Number.isFinite(r.subScores.buildingCondition.value!)).toBe(true);
    expect(r.composite).not.toBeNull();
  });

  it('has a class multiplier for every class the classifier can emit', () => {
    for (const c of ['A', 'B', 'C', 'I'] as const) {
      expect(Number.isFinite(SCORING_CONFIG.classMult[c])).toBe(true);
    }
  });
});
