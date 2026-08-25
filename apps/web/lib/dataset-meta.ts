/**
 * What each city dataset actually is, for the structured data that cites it.
 *
 * WHY THIS FILE EXISTS. A report's JSON-LD lists the datasets it was derived
 * from as schema.org Dataset nodes, and Google validates those the way it
 * validates a dataset publisher's own page: `description` is required and its
 * absence is a hard error, `creator` and `license` are warnings. We were
 * emitting a name and a URL and nothing else.
 *
 * THE TEXT IS THE CITY'S, NOT OURS. Every name, description and attribution
 * below was read from the dataset's own metadata endpoint
 * (data.cityofnewyork.us/api/views/<id>.json) and trimmed at a sentence
 * boundary. Writing our own summary of somebody else's dataset would be a
 * paraphrase presented as a description of a public record, which is the one
 * thing this product does not do.
 *
 * ABOUT THE LICENCE. These datasets declare no machine-readable licence in
 * their own metadata -- the field comes back empty for all four. What governs
 * them is the portal's Terms of Use, so that is what is linked, rather than
 * asserting a named licence the city has not claimed.
 *
 * THE URL CHANGES MEANING. dataset_versions.source_url is the CSV export
 * endpoint, which is the right thing to fetch and the wrong thing to publish as
 * `url`: that should be the page a person lands on. The export becomes
 * `distribution`, where it belongs.
 */

/** NYC Open Data publishes under the city's Terms of Use; no dataset names one. */
export const NYC_TERMS = 'https://www.nyc.gov/home/terms-of-use.page';

export interface DatasetMeta {
  name: string;
  description: string;
  /** The agency, exactly as the dataset attributes itself. */
  creator: string;
  /** The four-by-four Socrata id, which is also the landing page. */
  id: string;
}

export const DATASET_META: Record<string, DatasetMeta> = {
  hpd_violations: {
    id: 'wvxf-dwi5',
    name: 'Housing Maintenance Code Violations',
    creator: 'Department of Housing Preservation and Development (HPD)',
    description:
      'Pursuant to New York City’s Housing Maintenance Code, the Department of Housing '
      + 'Preservation and Development (HPD) issues violations against conditions, in rental '
      + 'dwelling units and buildings, that have been verified to violate the New York City '
      + 'Housing Maintenance Code (HMC) or the New York State Multiple Dwelling Law (MDL).',
  },
  hpd_registrations: {
    id: 'tesw-yqqr',
    name: 'Multiple Dwelling Registrations',
    creator: 'Department of Housing Preservation and Development (HPD)',
    description:
      'Pursuant to New York City’s Housing Maintenance Code, the Department of Housing '
      + 'Preservation and Development (HPD) collects registration information from owners of '
      + 'residential rental units. Owners are required to register if they own residential '
      + 'buildings with three or more units, or one- or two-family homes in which neither they '
      + 'nor their immediate family live.',
  },
  hpd_contacts: {
    id: 'feu5-w2e2',
    name: 'Registration Contacts',
    creator: 'Department of Housing Preservation and Development (HPD)',
    description:
      'Contains information about organizations or individuals listed on a Multiple Dwelling '
      + 'Registration form.',
  },
  pluto_latest: {
    id: '64uk-42ks',
    name: 'Primary Land Use Tax Lot Output (PLUTO)',
    creator: 'Department of City Planning (DCP)',
    description:
      'Extensive land use and geographic data at the tax lot level. The PLUTO files contain '
      + 'more than seventy fields derived from data maintained by city agencies.',
  },
};

export function landingUrl(meta: DatasetMeta): string {
  return `https://data.cityofnewyork.us/d/${meta.id}`;
}
