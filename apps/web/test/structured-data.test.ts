import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DATASET_META, NYC_TERMS, landingUrl } from '../lib/dataset-meta';

/**
 * The JSON-LD block is the only place in this codebase that writes raw HTML.
 * It exists because structured data has to be a script element, and the escape
 * it relies on is one regex. That regex is worth a test: the failure mode is a
 * closing tag inside a building's own address ending the script early and
 * putting whatever follows into the document as markup.
 *
 * The address comes from HPD registration data rather than from a visitor, so
 * this is defence in depth. City records are still data we did not write.
 */
function serialize(schema: unknown): string {
  // Mirrors BuildingSchema exactly.
  return JSON.stringify(schema).replace(/</g, '\\u003c');
}

describe('structured data cannot break out of its script element', () => {
  it('neutralises a closing script tag hidden in an address', () => {
    const html = serialize({
      name: '123 EVIL STREET</script><img src=x onerror=alert(1)>',
    });
    expect(html).not.toContain('</script>');
    expect(html).not.toContain('<img');
    expect(html).toContain('\\u003c/script');
  });

  it('still parses back to the original value', () => {
    const name = 'A</script>B<C';
    const parsed = JSON.parse(serialize({ name })) as { name: string };
    // Escaping must be lossless: the record has to survive the round trip or we
    // are publishing something other than what the city recorded.
    expect(parsed.name).toBe(name);
  });

  it('escapes every angle bracket, not just the first', () => {
    const html = serialize({ a: '<<<', b: '<x><y>' });
    expect(html.match(/\\u003c/g)).toHaveLength(5);
    expect(html).not.toMatch(/(?<!\\u003)</);
  });
});

/**
 * Google validates the Dataset nodes in `isBasedOn` as if we published those
 * datasets: a missing `description` is an error against the page, and missing
 * `creator` or `license` are warnings. We shipped name-and-URL only and Search
 * Console flagged all three.
 *
 * The metadata is hand-transcribed from each dataset's own endpoint, so a
 * dataset added later with no entry is the likely regression -- it must be
 * dropped from the markup rather than emitted incomplete.
 */
describe('cited datasets are described completely or not at all', () => {
  it('has a name, a description and a creator for every dataset we load', () => {
    for (const [slug, meta] of Object.entries(DATASET_META)) {
      expect(meta.name, slug).toBeTruthy();
      expect(meta.creator, slug).toMatch(/Department of/);
      // Google wants prose, not a label. Fifty is not a rule, it is a floor
      // below which nothing describes a public dataset.
      expect(meta.description.length, slug).toBeGreaterThan(50);
      expect(meta.id, slug).toMatch(/^[a-z0-9]{4}-[a-z0-9]{4}$/);
    }
  });

  it('points url at the landing page and the CSV at the distribution', () => {
    const meta = DATASET_META.hpd_violations!;
    expect(landingUrl(meta)).toBe('https://data.cityofnewyork.us/d/wvxf-dwi5');
    // The export endpoint must never be the dataset's own address.
    expect(landingUrl(meta)).not.toContain('rows.csv');
  });

  it('covers every dataset the sync actually writes', () => {
    // These are the four rows in aptright.dataset_versions. A fifth appearing
    // without an entry here silently loses its citation.
    for (const slug of ['hpd_violations', 'hpd_registrations', 'hpd_contacts', 'pluto_latest']) {
      expect(DATASET_META[slug], slug).toBeDefined();
    }
  });

  it('links a licence the city actually publishes under', () => {
    // Not an SPDX identifier: these datasets declare no licence of their own,
    // and inventing one would be a claim about someone else's terms.
    expect(NYC_TERMS).toBe('https://www.nyc.gov/home/terms-of-use.page');
  });
});

/**
 * Google's Dataset validator accepts only Person or Organization for `creator`
 * and rejects subtypes: GovernmentOrganization is correct schema.org, is the
 * more accurate word for a city agency, and produced "Invalid object type for
 * field creator" on every report page.
 *
 * A source assertion rather than a render, because the risk here is somebody
 * reading the markup, noticing that Organization understates what HPD is, and
 * making it more precise again.
 */
describe('dataset creator uses the type Google will accept', () => {
  const source = readFileSync(
    new URL('../app/b/[bbl]/BuildingSchema.tsx', import.meta.url), 'utf8');

  it('declares creator as a plain Organization', () => {
    expect(source).toContain("creator: { '@type': 'Organization'");
  });

  it('does not reach for a more specific subtype', () => {
    expect(source).not.toContain("'@type': 'GovernmentOrganization'");
  });
});

/**
 * The title tag is the strongest on-page ranking signal and the line a person
 * decides to click. It used to read "543 WEST 146TH STREET | AptRight" — brand
 * first, finding nowhere — and a search for that building's address plus
 * "violations" returned a competitor at position one titled "267 West 146
 * Street, Manhattan: 100+ Open HPD Violations", with this site absent from the
 * page for a page it had indexed.
 *
 * A source assertion, because the regression is somebody tidying the title back
 * into a brand template.
 */
describe('the building title leads with the finding', () => {
  const source = readFileSync(
    new URL('../app/b/[bbl]/page.tsx', import.meta.url), 'utf8');

  it('puts the open violation count in the title', () => {
    expect(source).toContain('Open HPD Violation');
    expect(source).toContain('const title = `${where}: ${finding}`');
  });

  it('does not lead with the brand', () => {
    expect(source).not.toContain('} | AptRight`;');
  });

  it('sends addresses through title case, not raw HPD capitals', () => {
    expect(source).toContain('titleCase(s.address');
  });
});
