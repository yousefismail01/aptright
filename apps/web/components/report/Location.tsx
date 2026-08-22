import type { LocationContext } from '@aptscore/contracts';
import { Provenance } from './Provenance';
import { RouteBullet } from './RouteBullet';

export function Location({ location }: { location: LocationContext }) {
  const { stations, parks, linesNearby } = location;
  if (stations.length === 0 && parks.length === 0) return null;

  return (
    <section aria-labelledby="loc-heading" className="p-6">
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
          <ul className="mt-3 divide-y divide-rule-soft">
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
          <ul className="mt-3 divide-y divide-rule-soft">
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

      <Provenance>
        Walk times are estimated from straight line distance with an allowance for the street grid,
        not routed directions. Elevator entrances come from the MTA feed and are not a guarantee of
        step free access.
      </Provenance>
    </section>
  );
}
