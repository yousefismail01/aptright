'use client';

import { useState } from 'react';
import type { LocationContext, NearbyPlace } from '@aptscore/contracts';

const LINE_COLOR: Record<string, string> = {
  '1': 'bg-red-600', '2': 'bg-red-600', '3': 'bg-red-600',
  '4': 'bg-green-700', '5': 'bg-green-700', '6': 'bg-green-700',
  '7': 'bg-purple-600',
  A: 'bg-blue-700', C: 'bg-blue-700', E: 'bg-blue-700',
  B: 'bg-orange-500', D: 'bg-orange-500', F: 'bg-orange-500', M: 'bg-orange-500',
  N: 'bg-yellow-400', Q: 'bg-yellow-400', R: 'bg-yellow-400', W: 'bg-yellow-400',
  G: 'bg-lime-500', J: 'bg-amber-700', Z: 'bg-amber-700', L: 'bg-neutral-500',
  S: 'bg-neutral-500', SIR: 'bg-blue-900',
};

function Bullet({ route }: { route: string }) {
  const color = LINE_COLOR[route] ?? 'bg-ink';
  const text = ['N', 'Q', 'R', 'W'].includes(route) ? 'text-ink' : 'text-paper';
  return (
    <span
      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${color} ${text}`}
      title={`${route} train`}
    >
      {route}
    </span>
  );
}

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
        <span className="block font-mono text-sm">{right}</span>
        {rightSub && <span className="block font-mono text-[0.7rem] text-ink-faint">{rightSub}</span>}
      </span>
    </li>
  );
}

function places(list: NearbyPlace[], empty: string) {
  if (list.length === 0) return <p className="py-4 text-sm text-ink-faint">{empty}</p>;
  return (
    <ul className="divide-y divide-rule">
      {list.map((p) => (
        <Row
          key={p.name + p.distanceM}
          title={p.name}
          sub={p.subtype ?? undefined}
          right={`~${p.walkMinutes} min`}
          rightSub={p.distanceM < 1000 ? `${p.distanceM} m` : `${(p.distanceM / 1000).toFixed(1)} km`}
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
export function Explore({ location, area }: { location: LocationContext; area: string | null }) {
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
    <section aria-labelledby="explore-heading" className="rounded-sm border border-rule bg-paper-raised p-6 shadow-card">
      <p className="eyebrow">Around here</p>
      <h2 id="explore-heading" className="font-display mt-1 text-2xl leading-tight">
        Explore {area ?? 'the neighborhood'}
      </h2>

      <div role="tablist" aria-label="Nearby places" className="mt-4 flex flex-wrap gap-1.5">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={active === t.id}
            onClick={() => setActive(t.id)}
            className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
              active === t.id
                ? 'border-ink bg-ink text-paper'
                : 'border-rule text-ink-soft hover:border-ink hover:text-ink'
            }`}
          >
            {t.label}
            <span className={`ml-1.5 font-mono text-xs ${active === t.id ? 'text-paper/60' : 'text-ink-faint'}`}>
              {t.count}
            </span>
          </button>
        ))}
      </div>

      <div className="mt-4" role="tabpanel">
        {active === 'trains' && (
          <ul className="divide-y divide-rule">
            {location.stations.map((s) => (
              <li key={s.stopName + s.distanceM} className="flex items-center justify-between gap-4 py-2.5">
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-1.5">
                    {s.routes.map((r) => <Bullet key={r} route={r} />)}
                    <span className="ml-1 truncate text-sm font-medium">{s.stopName}</span>
                  </span>
                  {s.hasElevatorEntrance && (
                    <span className="mt-1 block text-xs text-ink-faint">Has an elevator entrance</span>
                  )}
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-mono text-sm">~{s.walkMinutes} min</span>
                  <span className="block font-mono text-[0.7rem] text-ink-faint">
                    {s.distanceM < 1000 ? `${s.distanceM} m` : `${(s.distanceM / 1000).toFixed(1)} km`}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}

        {active === 'parks' && (
          <ul className="divide-y divide-rule">
            {location.parks.map((p) => (
              <Row
                key={p.name}
                title={p.name}
                sub={[p.category?.toLowerCase(), p.acres ? `${p.acres.toLocaleString()} acres` : null]
                  .filter(Boolean).join(' · ')}
                right={p.adjacent ? 'Adjacent' : `~${p.walkMinutes} min`}
                rightSub={p.adjacent ? undefined : `${p.distanceM} m`}
              />
            ))}
          </ul>
        )}

        {active === 'schools' && places(location.schools, 'No schools within a 20 minute walk.')}
        {active === 'colleges' && places(location.colleges, 'No colleges within a 20 minute walk.')}
        {active === 'museums' && places(location.museums, 'No museums within a 20 minute walk.')}
        {active === 'libraries' && places(location.libraries, 'No libraries within a 20 minute walk.')}
      </div>

      <p className="mt-5 border-t border-rule pt-4 text-xs leading-relaxed text-ink-faint">
        Walk times are estimated from straight line distance with an allowance for the street grid,
        not routed directions. Schools come from the Department of Education; colleges, museums and
        libraries from OpenStreetMap.
      </p>
    </section>
  );
}
