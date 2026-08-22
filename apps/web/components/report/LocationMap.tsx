/**
 * Where the building actually is.
 *
 * Google's Maps Embed API rather than the JavaScript one: it is free with
 * unlimited usage, needs no billing account, and ships no script to the page.
 * An iframe is the whole implementation.
 *
 * THE KEY IS PUBLIC BY DESIGN. It travels in the iframe URL, so `NEXT_PUBLIC_`
 * is honest rather than careless. What keeps it from being used elsewhere is an
 * HTTP referrer restriction on the key itself, set in the Google console. A key
 * without that restriction is one anyone can lift from the page source and
 * spend against your quota, so it is not optional.
 *
 * WHEN THERE IS NO KEY the component renders nothing at all. That keeps the
 * page whole before the key exists and if it is ever revoked, rather than
 * leaving a broken frame where a map should be.
 *
 * PRIVACY. Loading this tells Google the visitor's IP and which building they
 * are looking at, and Google may set cookies. That is disclosed in the privacy
 * policy; it is the only third party on a report page that sees anything about
 * the reader.
 */
export function LocationMap({
  lat, lon, label,
}: { lat: number | null; lon: number | null; label: string }) {
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY;
  if (!key || lat === null || lon === null) return null;

  // Coordinates rather than the address string: the address is HPD's spelling
  // and geocoding it again would risk landing on a different lot, which is the
  // one failure this product exists to avoid.
  const src = 'https://www.google.com/maps/embed/v1/place'
    + `?key=${encodeURIComponent(key)}`
    + `&q=${lat},${lon}`
    + '&zoom=16';

  return (
    <div className="overflow-hidden rounded-sm border border-rule bg-paper-well">
      <iframe
        src={src}
        title={`Map showing ${label}`}
        loading="lazy"
        // Fullscreen and nothing else. Bare `fullscreen` in this attribute means
        // `fullscreen 'src'`, so it is granted to the frame's own origin rather
        // than to anything the frame might later navigate to. The embed needs
        // no access to anything about the visitor beyond the coordinates that
        // are already in the URL, and this grants none.
        allow="fullscreen"
        referrerPolicy="no-referrer-when-downgrade"
        className="block h-64 w-full border-0 lg:h-full lg:min-h-[22rem]"
      />
    </div>
  );
}
