import type { Report } from '@aptscore/contracts';
import { SITE_URL } from '../../../lib/site';

/**
 * Structured data for the building.
 *
 * Deliberately modest. The obvious move for a page carrying a 0 to 100 number
 * is `aggregateRating`, which is what produces star snippets in search results
 * — and it would be a lie twice over. That property means user reviews, we have
 * none, and Google's own guidance treats a self-assigned score marked up as a
 * rating as spam. A manual action would cost the whole domain.
 *
 * What is here is only what the city already published: the address, the lot,
 * the year built, the apartment count, and the government datasets the page is
 * derived from. All of it verifiable, none of it invented.
 */
export function BuildingSchema({ report }: { report: Report }) {
  const { address, metrics } = report;
  const url = `${SITE_URL}/b/${address.bbl}`;
  const label = address.label.replace(/, USA$/, '');
  const [street, locality] = label.split(',').map((s) => s.trim());

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'ApartmentComplex',
    '@id': url,
    url,
    name: street || label,
    address: {
      '@type': 'PostalAddress',
      streetAddress: street || label,
      addressLocality: locality || 'New York',
      addressRegion: 'NY',
      addressCountry: 'US',
      ...(metrics?.bbl ? { postalCode: undefined } : {}),
    },
    ...(address.lat && address.lon
      ? { geo: { '@type': 'GeoCoordinates', latitude: address.lat, longitude: address.lon } }
      : {}),
    ...(metrics?.yearBuilt ? { yearBuilt: String(metrics.yearBuilt) } : {}),
    ...(metrics?.unitCountEffective
      ? { numberOfAccommodationUnits: {
        '@type': 'QuantitativeValue', value: metrics.unitCountEffective,
      } }
      : {}),
    identifier: {
      '@type': 'PropertyValue',
      // The city's own key for the lot. Naming it lets anyone check our work
      // against HPD Online without going through us.
      name: 'BBL (Borough Block Lot)',
      value: address.bbl,
    },
    isBasedOn: report.sources.map((s) => ({
      '@type': 'Dataset',
      name: s.dataset,
      url: s.sourceUrl,
      ...(s.dataAsOf ? { temporalCoverage: s.dataAsOf } : {}),
    })),
  };

  return (
    <script
      type="application/ld+json"
      // Serialised through JSON.stringify, so nothing from the record can break
      // out of the script element.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }}
    />
  );
}
