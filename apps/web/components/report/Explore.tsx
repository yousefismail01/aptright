'use client';

import { useState } from 'react';
import type { LocationContext, NearbyPlace } from '@aptscore/contracts';
import { Provenance } from './Provenance';
import { RouteBullet } from './RouteBullet';
import { LocationMap } from './LocationMap';

/**
 * Miles, because that is the unit a New Yorker judges a walk in. The metres we
 * store are what the haversine produced; converting at the edge keeps the
 * stored figure honest and the shown figure legible.
 */
function miles(m: number): string {
  const mi = m / 1609.34;
  // Two decimals throughout: most of these are under a quarter mile, and one
  // decimal collapses half the list to "0.1 miles".
  return `${mi.toFixed(2)} ${mi === 1 ? 'mile' : 'miles'}`;
}

/** Where a "view on Google Maps" link should search, per tab. */
const MAPS_QUERY: Record<string, string> = {
  trains: 'subway+station', parks: 'park', schools: 'school',
  colleges: 'college', museums: 'museum', libraries: 'library',
};

function Row({
  title, sub, right, rightSub,
}: { title: string; sub?: React.ReactNode; right: string; rightSub?: string }) {
  return (
    <li className="flex items-center justify-between gap-4 py-2.5">
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{title}</span>
        {sub && <span className="block text-xs text-ink-faint">{sub}</span>}
      </span>
      <span className="shrink-0 text-right">
        <span className="font-record block text-sm">{right}</span>
        {rightSub && <span className="font-record block text-[0.7rem] text-ink-faint">{rightSub}</span>}
      </span>
    </li>
  );
}

function places(list: NearbyPlace[], empty: string) {
  if (list.length === 0) return <p className="py-4 text-sm text-ink-faint">{empty}</p>;
  return (
    <ul className="divide-y divide-rule-soft">
      {list.map((p) => (
        <Row
          key={p.name + p.distanceM}
          title={p.name}
          sub={p.subtype ?? undefined}
          right={miles(p.distanceM)}
          rightSub={`~${p.walkMinutes} min walk`}
        />
      ))}
    </ul>
  );
}

/**
 * What is actually around the address.
 *
 * Tabs rather than six stacked lists, because almost nobody wants all of it.
 * A family checks schools, a student checks colleges, everyone checks the
 * trains. Showing one at a time keeps the section short and lets people go
 * straight to the thing they care about.
 */
export function Explore({ location, area, lat, lon, label }: {
  location: LocationContext;
  area: string | null;
  lat: number | null;
  lon: number | null;
  label: string;
}) {
  const tabs = [
    { id: 'trains', label: 'Trains', count: location.stations.length },
    { id: 'parks', label: 'Parks', count: location.parks.length },
    { id: 'schools', label: 'Schools', count: location.schools.length },
    { id: 'colleges', label: 'Colleges', count: location.colleges.length },
    { id: 'museums', label: 'Museums', count: location.museums.length },
    { id: 'libraries', label: 'Libraries', count: location.libraries.length },
  ].filter((t) => t.count > 0);

  const [active, setActive] = useState(tabs[0]?.id ?? 'trains');
  if (tabs.length === 0) return null;

  return (
    <section aria-labelledby="explore-heading" className="p-6">
      <p className="eyebrow">Around here</p>
      <h2 id="explore-heading" className="font-display mt-1 text-2xl leading-tight">
        Explore {area ?? 'the neighborhood'}
      </h2>

      {/* Underlined tabs on a shared rule rather than pills. One horizontal
          run that scrolls: wrapping turned six categories into three ragged
          rows on a phone and made the selected one hard to find. The marker is
          the same 2px ink edge the site header uses for the section you are in,
          so "selected" means one thing everywhere. */}
      <div
        role="tablist"
        aria-label="Nearby places"
        className="-mx-6 mt-5 flex gap-6 overflow-x-auto border-b border-rule px-6
                   [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={active === t.id}
            onClick={() => setActive(t.id)}
            className={`-mb-px shrink-0 whitespace-nowrap border-b-2 pb-2.5 text-[0.95rem]
                        transition-colors ${
              active === t.id
                ? 'border-ink font-medium text-ink'
                : 'border-transparent text-ink-soft hover:text-ink'
            }`}
          >
            {t.label}
            <span className={`font-record ml-1.5 text-xs ${
              active === t.id ? 'text-ink-faint' : 'text-ink-mute'
            }`}
            >
              {t.count}
            </span>
          </button>
        ))}
      </div>

      <div className="mt-5 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-5">
        <div role="tabpanel">
          <h3 className="font-display text-lg leading-tight">
            {tabs.find((t) => t.id === active)?.label}
          </h3>
          <div className="mt-3">
        {active === 'trains' && (
          <ul className="divide-y divide-rule-soft">
            {location.stations.map((s) => (
              <li key={s.stopName + s.distanceM} className="flex items-center justify-between gap-4 py-2.5">
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-1.5">
                    {s.routes.map((r) => <RouteBullet key={r} route={r} />)}
                    <span className="ml-1 truncate text-sm">
                      <span className="text-ink-faint">at </span>
                      <span className="font-medium">{s.stopName}</span>
                    </span>
                  </span>
                  {s.hasElevatorEntrance && (
                    <span className="mt-1 block text-xs text-ink-faint">Has an elevator entrance</span>
                  )}
                </span>
                <span className="shrink-0 text-right">
                  <span className="font-record block text-sm">{miles(s.distanceM)}</span>
                  <span className="font-record block text-[0.7rem] text-ink-faint">
                    ~{s.walkMinutes} min walk
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}

        {active === 'parks' && (
          <ul className="divide-y divide-rule-soft">
            {location.parks.map((p) => (
              <Row
                key={p.name}
                title={p.name}
                sub={[p.category?.toLowerCase(), p.acres ? `${p.acres.toLocaleString()} acres` : null]
                  .filter(Boolean).join(' · ')}
                right={p.adjacent ? 'Adjacent' : miles(p.distanceM)}
                rightSub={p.adjacent ? undefined : `~${p.walkMinutes} min walk`}
              />
            ))}
          </ul>
        )}

        {active === 'schools' && places(location.schools, 'No schools within a 20 minute walk.')}
        {active === 'colleges' && places(location.colleges, 'No colleges within a 20 minute walk.')}
        {active === 'museums' && places(location.museums, 'No museums within a 20 minute walk.')}
        {active === 'libraries' && places(location.libraries, 'No libraries within a 20 minute walk.')}
          </div>

          {/* The reference's escape hatch: everything here is walking distance
              from one point, and at some stage a reader wants the real map for
              directions rather than a list of straight line estimates. */}
          {lat !== null && lon !== null && (
            <a
              href={`https://www.google.com/maps/search/${MAPS_QUERY[active] ?? ''}/@${lat},${lon},16z`}
              target="_blank"
              rel="noreferrer"
              className="mt-4 inline-block text-sm font-medium text-note underline
                         decoration-note/40 underline-offset-4 hover:decoration-note"
            >
              View {(tabs.find((t) => t.id === active)?.label ?? '').toLowerCase()} on Google Maps
            </a>
          )}
        </div>

        <div className="mt-4 lg:mt-0">
          <LocationMap lat={lat} lon={lon} label={label} />
        </div>
      </div>

      <Provenance>
        Walk times are estimated from straight line distance with an allowance for the street grid,
        not routed directions. Schools come from the Department of Education; colleges, museums and
        libraries from OpenStreetMap.
      </Provenance>
    </section>
  );
}
