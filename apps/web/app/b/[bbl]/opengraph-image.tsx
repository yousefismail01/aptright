import { ImageResponse } from 'next/og';
import { buildingSummary } from '../../../lib/building-summary';
import { describeBbl } from '../../../lib/format';

export const runtime = 'nodejs';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'AptRight building report';

/**
 * The preview card a shared link renders.
 *
 * Renters pass listings around in group chats constantly, and a generic image
 * wastes that entirely. This shows the actual verdict for the building, so the
 * share itself carries the finding: someone who never asked about this product
 * sees "109 open hazardous violations, against a typical 3 nearby" before they
 * click anything.
 *
 * This is the reason the route is /b/[bbl] rather than a query string. Next
 * generates social images per route, and a query string gives it nothing to
 * work from.
 */
/**
 * Satori, which renders these images, has no access to system fonts: naming
 * Georgia in a style produced a 500 rather than a fallback. The font data has
 * to be supplied, so it is fetched once and cached for a year, since a font
 * file at a versioned URL never changes.
 */
async function displayFont(weight: 400 | 700): Promise<ArrayBuffer | null> {
  try {
    const css = await fetch(
      `https://fonts.googleapis.com/css2?family=Roboto:wght@${weight}`,
      // A legacy user agent makes Google serve TTF instead of woff2, which
      // Satori cannot read.
      { headers: { 'user-agent': 'Mozilla/4.0' }, next: { revalidate: 31536000 } },
    ).then((r) => r.text());
    const url = /https:\/\/[^)]+\.ttf/.exec(css)?.[0];
    if (!url) return null;
    return await fetch(url, { next: { revalidate: 31536000 } }).then((r) => r.arrayBuffer());
  } catch {
    return null;
  }
}

export default async function Image({ params }: { params: Promise<{ bbl: string }> }) {
  const { bbl } = await params;
  const [s, regular, bold] = await Promise.all([
    buildingSummary(bbl).catch(() => null),
    displayFont(400),
    displayFont(700),
  ]);

  const ink = '#191815';
  const paper = '#ffffff';
  const signal = '#bf3a1e';
  const good = '#2a6a5a';
  const caution = '#a36a18';
  const faint = '#807c73';

  const accent =
    s?.score === null || s === null ? faint
      : s.score >= 75 ? good
        : s.score >= 50 ? caution
          : signal;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%', height: '100%', display: 'flex', flexDirection: 'column',
          background: paper, color: ink, padding: '64px 72px',
          fontFamily: 'Roboto', position: 'relative',
        }}
      >
        <div style={{ display: 'flex', position: 'absolute', top: 0, left: 0, right: 0, height: 14, background: accent,}} />

        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 8 }}>
          <svg width="38" height="38" viewBox="0 0 32 32">
            <rect width="32" height="32" rx="5" fill={ink} />
            <rect x="7" y="7" width="4.75" height="4.75" fill={paper} />
            <rect x="14.5" y="7" width="4.75" height="4.75" fill={paper} />
            <rect x="7" y="14.5" width="4.75" height="4.75" fill={paper} />
            <rect x="14.5" y="14.5" width="4.75" height="4.75" fill={signal} />
            <path d="M7 22h12.25v6.5H7z" fill={paper} />
            <rect x="12" y="25.25" width="2.5" height="3.25" fill={ink} />
          </svg>
          <div style={{ display: 'flex', fontSize: 30, letterSpacing: -0.5, fontWeight: 700}}>AptRight</div>
        </div>

        {s === null ? (
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 90 }}>
            <div style={{ display: 'flex', fontSize: 68, lineHeight: 1.05, fontWeight: 700}}>No record on file</div>
            <div style={{ display: 'flex', fontSize: 30, color: faint, marginTop: 24}}>
              The city holds nothing for this building.
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, marginTop: 54 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 40 }}>
              <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                <div style={{ display: 'flex', fontSize: 66, lineHeight: 1.05, color: accent, fontWeight: 700}}>{s.headline}</div>
                <div style={{ display: 'flex', fontSize: 31, color: '#54514a', marginTop: 26, lineHeight: 1.35}}>
                  {s.openHazardous > 0
                    ? `${s.openHazardous} open hazardous violation${s.openHazardous === 1 ? '' : 's'}`
                      + (s.medianOpen !== null ? `, against a typical ${Math.round(s.medianOpen)} nearby` : '')
                    : 'No open hazardous violations on file'}
                </div>
                {s.stabilizedUnits !== null && s.stabilizedUnits > 0 && (
                  <div style={{ display: 'flex', fontSize: 27, color: good, marginTop: 14}}>
                    {`${s.stabilizedUnits} apartments here are rent stabilized`}
                  </div>
                )}
              </div>
              {s.score !== null && (
                <div style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center',
                  border: `5px solid ${accent}`, padding: '14px 30px', transform: 'rotate(-2.5deg)',
                }}>
                  <div style={{ display: 'flex', fontSize: 84, lineHeight: 1, color: accent, fontWeight: 700}}>{s.score}</div>
                  <div style={{ display: 'flex', fontSize: 17, color: faint, letterSpacing: 3}}>OUT OF 100</div>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flex: 1 }} />

            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', width: 150, height: 4, background: accent}} />
              <div style={{ display: 'flex', fontSize: 27, marginTop: 18}}>
                {s.address ?? describeBbl(s.bbl)}
              </div>
              <div style={{ display: 'flex', fontSize: 20, color: faint, marginTop: 8, letterSpacing: 2}}>
                {[s.nta, s.unitCount ? `${s.unitCount} APARTMENTS` : null, 'APTRIGHT.COM']
                  .filter(Boolean).join('  ·  ').toUpperCase()}
              </div>
            </div>
          </div>
        )}
      </div>
    ),
    {
      ...size,
      ...(regular
        ? {
          fonts: [
            { name: 'Roboto', data: regular, style: 'normal' as const, weight: 400 as const },
            ...(bold
              ? [{ name: 'Roboto', data: bold, style: 'normal' as const, weight: 700 as const }]
              : []),
          ],
        }
        : {}),
    },
  );
}
