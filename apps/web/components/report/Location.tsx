import type { LocationContext } from '@aptscore/contracts';

/** Official-ish colours for the trunk lines, so a route reads at a glance. */
const LINE_COLOR: Record<string, string> = {
  '1': 'bg-red-600', '2': 'bg-red-600', '3': 'bg-red-600',
  '4': 'bg-green-700', '5': 'bg-green-700', '6': 'bg-green-700',
  '7': 'bg-purple-600',
  A: 'bg-blue-700', C: 'bg-blue-700', E: 'bg-blue-700',
  B: 'bg-orange-500', D: 'bg-orange-500', F: 'bg-orange-500', M: 'bg-orange-500',
  N: 'bg-yellow-400', Q: 'bg-yellow-400', R: 'bg-yellow-400', W: 'bg-yellow-400',
  G: 'bg-lime-500', J: 'bg-amber-700', Z: 'bg-amber-700', L: 'bg-ink-soft',
  S: 'bg-ink-soft', SIR: 'bg-blue-900',
};

function RouteBullet({ route }: { route: string }) {
  const color = LINE_COLOR[route] ?? 'bg-ink';
  // Yellow lines need dark text to stay legible.
  const text = ['N', 'Q', 'R', 'W'].includes(route) ? 'text-ink' : 'text-white';
  return (
    <span
      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${color} ${text}`}
      title={`${route} train`}
    >
      {route}
    </span>
  );
}

export function Location({ location }: { location: LocationContext }) {
  const { stations, parks, linesNearby } = location;
  if (stations.length === 0 && parks.length === 0) return null;

  return (
    <section aria-labelledby="loc-heading" className="rounded-sm border border-rule bg-paper-raised p-6 shadow-card">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="loc-heading" className="font-display text-xl">Getting around</h2>
        {linesNearby.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 text-xs text-ink-faint">
              {linesNearby.length} line{linesNearby.length === 1 ? '' : 's'} within a 20 min walk:
            </span>
            {linesNearby.map((r) => <RouteBullet key={r} route={r} />)}
          </div>
        )}
      </div>

      {stations.length > 0 && (
        <div className="mt-4">
          <h3 className="eyebrow">Subway</h3>
          <ul className="mt-3 divide-y divide-rule">
            {stations.map((s) => (
              <li key={s.stopName} className="flex items-center justify-between gap-4 py-2.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {s.routes.map((r) => <RouteBullet key={r} route={r} />)}
                    <span className="ml-1 truncate text-sm font-medium">
                      {s.stopName}
                    </span>
                  </div>
                  {s.hasElevatorEntrance && (
                    <span className="mt-1 block text-xs text-ink-faint">
                      Has an elevator entrance
                    </span>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-mono text-sm font-medium">
                    ~{s.walkMinutes} min
                  </div>
                  <div className="font-mono text-xs text-ink-faint">
                    {s.distanceM < 1000
                      ? `${s.distanceM} m`
                      : `${(s.distanceM / 1000).toFixed(1)} km`}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {parks.length > 0 && (
        <div className="mt-5">
          <h3 className="eyebrow">
            Parks &amp; open space
          </h3>
          <ul className="mt-3 divide-y divide-rule">
            {parks.map((p) => (
              <li key={p.name} className="flex items-center justify-between gap-4 py-2.5">
                <div className="min-w-0">
                  <span className="block truncate text-sm font-medium">{p.name}</span>
                  <span className="text-xs text-ink-faint">
                    {[
                      p.category ? p.category.toLowerCase() : null,
                      p.acres ? `${p.acres.toLocaleString()} acres` : null,
                    ].filter(Boolean).join(' · ')}
                  </span>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-mono text-sm font-medium">
                    {p.adjacent ? 'Adjacent' : `~${p.walkMinutes} min`}
                  </div>
                  {!p.adjacent && (
                    <div className="font-mono text-xs text-ink-faint">{p.distanceM} m</div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-5 border-t border-rule pt-4 text-xs leading-relaxed text-ink-faint">
        Walk times are estimated from straight-line distance with an allowance for the street
        grid — they are not routed directions, and they do not account for hills, crossings, or
        which entrance is open. Elevator entrances are taken from the MTA entrance feed and are
        not a certification of step-free access.
      </p>
    </section>
  );
}
