import type { LandlordPortfolio, PortfolioBuilding } from '@aptright/contracts';
import { query } from './db';

/**
 * The owner's record across every building HPD's filings attach to their name.
 *
 * 62% of buildings belong to a head officer named on more than one, and where
 * that record is consistent across a dozen buildings it says more about how a
 * tenancy will go than any single building's violation count. We report the
 * aggregate as fact, with counts, and never characterise the person.
 *
 * Returns null for single-building owners: "this landlord owns one building,
 * the one you are looking at" is not information.
 */
export async function landlordPortfolio(bbl: string): Promise<LandlordPortfolio | null> {
  const [p] = await query<{
    id: number; head_officer_name: string; building_count: number;
    total_units: number | null; open_hazardous: number;
    cure_rate: string | null; cure_rate_n: number;
    violations_per_unit_per_year: string | null;
  }>(
    `SELECT p.*
       FROM aptright.landlord_portfolios p
       JOIN aptright.building_metrics bm ON bm.portfolio_id = p.id
      WHERE bm.bbl = $1 AND p.building_count > 1`,
    [bbl],
  );
  if (!p) return null;

  // The heaviest records in the portfolio, excluding the building being viewed
  // -- the reader already has that one in front of them.
  const others = await query<{
    bbl: string; address: string | null; open_hazardous: number;
    unit_count_res: number | null; worse_than_pct_nta: number | null;
  }>(
    `SELECT bbl, address,
            (open_violations_b + open_violations_c) AS open_hazardous,
            unit_count_effective AS unit_count_res, worse_than_pct_nta
       FROM aptright.building_metrics
      WHERE portfolio_id = $1 AND bbl <> $2
      ORDER BY weighted_load DESC NULLS LAST
      LIMIT 5`,
    [p.id, bbl],
  );

  return {
    headOfficerName: p.head_officer_name,
    buildingCount: Number(p.building_count),
    totalUnits: p.total_units === null ? null : Number(p.total_units),
    openHazardous: Number(p.open_hazardous),
    cureRate: p.cure_rate === null ? null : Number(p.cure_rate),
    cureRateN: Number(p.cure_rate_n),
    violationsPerUnitPerYear:
      p.violations_per_unit_per_year === null ? null : Number(p.violations_per_unit_per_year),
    notableBuildings: others.map<PortfolioBuilding>((b) => ({
      bbl: b.bbl,
      address: b.address,
      openHazardous: Number(b.open_hazardous),
      unitCountRes: b.unit_count_res === null ? null : Number(b.unit_count_res),
      worseThanPctNta: b.worse_than_pct_nta === null ? null : Number(b.worse_than_pct_nta),
    })),
  };
}
