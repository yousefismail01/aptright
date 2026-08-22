import { SITE_URL } from '../lib/site';

/**
 * Who this site is, for the search result header.
 *
 * Google stopped printing raw URLs in results years ago. It shows a site name,
 * a favicon and a breadcrumb, and it works out the name from `WebSite`
 * structured data on the home page. Without this it guesses from the title tag
 * and the domain, which is how a site ends up listed as "aptright.com" rather
 * than "AptRight".
 *
 * This is the only place `Organization` appears. It carries no claims about the
 * business beyond its name, its site and its mark, because everything else here
 * is a fact about a building rather than about us.
 */
export function SiteSchema() {
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: SITE_URL,
        // The name Google shows above a result. Short on purpose: it is a
        // label, not a description.
        name: 'AptRight',
        alternateName: 'AptRight NYC',
        description:
          'The housing records New York City already keeps on any address: open '
          + 'violations, whether the landlord fixes them by the city deadline, '
          + 'rent stabilisation on file, and the trains nearby.',
        inLanguage: 'en-US',
        publisher: { '@id': `${SITE_URL}/#organization` },
      },
      {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: 'AptRight',
        url: SITE_URL,
        logo: {
          '@type': 'ImageObject',
          '@id': `${SITE_URL}/#logo`,
          url: `${SITE_URL}/icon.png`,
          width: 192,
          height: 192,
          caption: 'AptRight',
        },
        image: { '@id': `${SITE_URL}/#logo` },
      },
    ],
  };

  return (
    <script
      type="application/ld+json"
      // Serialised through JSON.stringify and the angle brackets escaped, so
      // nothing can close the script element early.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }}
    />
  );
}
