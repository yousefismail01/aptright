# AptRight — interface system

## Who this is for

A New Yorker forty minutes out of a viewing, with a broker waiting on an answer
tonight. Anxious, mildly suspicious, about to commit $40,000+ on fifteen minutes
of information. Not browsing.

**The verb is decide.** Secondarily *ask*, because the three questions they take
to the landlord are the only leverage they have.

## How it should feel

A public record, not a dashboard. The authority of a filed document and the
neutrality of a clerk. We publish negative claims about named businesses, so the
interface must read as "here is the file, check it yourself" rather than "here is
our opinion." Cool, checkable, unbothered. Never alarmist, never reassuring.

## Signature: the correct-by date

Every HPD violation carries a deadline **the city set**, not one we invented:
21 days for Class C, 30 for B, 90 for A. Whether the landlord met it is the most
honest signal in the dataset, because the standard is the Housing Maintenance
Code's rather than ours.

`components/report/Deadline.tsx` owns this. It appears in five places:

1. `RedFlags` — the lead finding: "109 of them are past the correction deadline
   HPD set, by a median of 2.2 years."
2. `ViolationsTable` — a `DeadlineBar` per row.
3. `ViolationsTable` — the **Overdue** status filter.
4. `ViolationsTable` — the **Longest overdue first** sort.
5. `CompareTable` — the "Past the city deadline" row, which separates two
   landlords that show the same open count.

**The bar is not linear.** A violation open since 2011 overruns its 21-day window
by 5,000 days; on a true scale the window would be a sub-pixel sliver. The window
holds the first 40% of the track and the overrun fills the rest on a log curve
capped at 5 years (`CAP_DAYS = 1825` — 10 years compressed the common 2-month to
2-year range into an indistinguishable cluster). The exact figure always prints
beside the bar, so nothing hides behind the compression.

**Subset rule, learned the hard way.** Any overdue count presented beneath the
open-hazardous headline must be computed over Class B and C only. Counting every
class printed "113 of them" under a headline of "109 violations" — an arithmetic
error on a page whose whole claim is that the arithmetic is checkable. See
`severeOf()` in `CompareTable` and `summarizeDeadlines(severe)` in `RedFlags`.

## Depth: borders only

Committed. No shadows anywhere — `boxShadow.card` and `.lift` are mapped to
`none` in the Tailwind config so no stale class breaks anything. A filed document
has edges, not elevation. Depth comes from the four-step rule progression and the
three surface levels.

Overlays (the autocomplete listbox) use `border-rule-strong` rather than a
shadow. Same strategy, heavier edge.

## Surfaces

One hue, only lightness moves. Warm, because paper is.

| Token | Value | Use |
|---|---|---|
| `paper` | `246 245 241` | the desk the record lies on — page ground, header |
| `paper-raised` | `255 255 255` | the sheet itself |
| `paper-sunk` | `250 249 245` | a section inset in the sheet |
| `paper-well` | `243 241 235` | a control cut into it, and the footer |

**The test that caught this:** remove every border mentally and see whether the
structure survives. It did not. `paper` and `paper-raised` were both pure white,
so the record had no presence of its own and the border was doing 100% of the
work — a drawn rectangle, not a surface. The sheet keeps pure white, which was
the explicit instruction and the right value for the thing you read; the ground
steps down instead. Now the elevation reads with no borders at all.

Inputs are **darker** than their surroundings, never lighter. A well is where you
put something in. This includes the resting address field in `CompactSearch`,
which is a control, not a sheet.

## The page shell

`.page` in globals.css — `max-width: 72rem`, `padding-inline: 1.25rem`, centred.
**Every** outer container uses it, with no exceptions.

Six pages once carried five different measures (6xl, 5xl, 3xl), and the header
was 5xl above a 6xl report, which put the wordmark 44px inside the record's own
left edge on the most-viewed page in the product. The header is global; if it
does not share an edge with the page beneath it, nothing on screen lines up.

Content inside a page may be narrower on purpose — `/how-it-works` and `/saved`
wrap their prose in `max-w-3xl`, and body copy uses `max-w-measure`. That is a
content decision. The shell never varies.

## The record sheet

Sections are divisions of one filed document, not a stack of cards.

```
.sheet          border + 4px radius + overflow hidden
.sheet-divided  hairline between each direct child
.sheet-tab      3px top edge, the status stamp
```

Applied by `ReportBody` (the panel stack), `Verdict`, `RedFlags`, the rail card
and `SampleReport`. Anything rendered *inside* a `Panel` (`ScoreBar`, `Landlord`,
`Explore`, `Sources`, `Location`, `RentStabilization`, `DataQuality`) carries
`p-6` and nothing else — no second edge inside the record.

## Palette

Every colour comes from where this data physically lives. None of them are brand.

| Token | Colour | What it means |
|---|---|---|
| `signal` | `191 58 30` HPD placard vermilion | overdue, Class C, open hazardous |
| `caution` | `163 106 24` manila tab | Class B, fixed late |
| `good` | `42 106 90` oxidised copper cornice | fixed inside the deadline |
| `note` | `58 74 122` blueprint indigo | informational, provenance |

`note` lands in two places, and only these two: the **Class I** badge in
`ViolationsTable`, and the `Provenance` disclosure (its label plus the left rule
on the opened paragraph). Class I is HPD's fourth class and covers both paperwork
and vacate orders, so it means "read this" rather than "this is bad" — grey said
nothing and vermilion would have lied. Indigo is the colour of a drawing that
shows its own construction lines, which is exactly what a provenance note is.
| `ink` → `ink-mute` | cast iron, four steps | all four are used |
| `rule-soft` → `rule-heavy` | four steps | matched to how much a boundary matters |

Held as raw RGB channels, never hex — Tailwind composes opacity as
`rgb(var(--x) / <alpha-value>)`, and with hex every modifier silently computes to
transparent.

**Restraint rule:** colour goes on findings, never on ornament. This is the rule
this system breaks most often, and it has been enforced three times now:

- `+` and `−` bullet marks are `ink-mute`; the numbers beside them carry it.
- Section eyebrows are always plain `.eyebrow`. "Open and hazardous" under a
  vermilion stamp said the same word twice; "In its favor" and "Against it" are
  labels, not findings.
- `RedFlags` has **no tinted background**. A full-bleed `signal-soft` panel was
  the loudest thing on any report and carried nothing the stamped edge did not.
  Category chips are `border-rule` on `paper-sunk`; only the count inside is
  vermilion.

On a bad building, vermilion should appear in roughly six places: two stamped
edges, the score, the open count, the overdue figure, and the bars. If you can
find a seventh, it is probably ornament.

## Typography: two voices, one lineage

- **Roboto** — everything we wrote. (Chosen by the user, following Zillow.)
- **Roboto Mono** — everything the city recorded: class letters, BBLs, violation
  IDs, dates, counts, scores, eyebrows.

`font-mono` maps to Roboto Mono, and every existing use of it in this codebase
was already on city data, so the split fell out correctly. `.font-record` is the
explicit opt-in. `.eyebrow` is mono because it labels a section of a record.

The score renders in the machine voice everywhere it appears — `Verdict` and
`CompareTable` both.

## Navigation

`components/chrome/SiteNav.tsx`. Three rules.

**Location is shown as a file tab.** The active section carries a 2px ink bottom
border landing on the header's own rule, so it reads as the tab of the folder you
have open. Same language as `.sheet-tab`, where a coloured edge already means
"the standing of the thing below". Never a pill, never a background fill.
`aria-current="page"` goes on it too.

**The tab is positioned by layout, not arithmetic.** The header row is a fixed
`h-14` with `items-stretch`, so each link fills it and its own bottom edge lands
on the border. The first version reached the same pixel with
`-mb-[calc(0.875rem+1px)]` against a matching `pb-` — a negative margin
cancelling a parent's padding, plus a calc that existed only to make the sum come
out. It looked identical and it was a lie: change the header padding and the
underline detaches.

**The shortlist lives in the drawer.** `/saved` was once linked from exactly one
place — inside the Save control, and only after you had already saved something
— so a returning visitor had no route to their own list. It is the only reason
this product exists on a second visit. Its count renders in the machine voice on
a `paper-well` chip, and is withheld until `useShortlist().ready`, because a
number that arrives late and changes reads as a glitch.

## The subway bullet

`components/report/RouteBullet.tsx` — one definition, used by `Location` and
`Explore`.

These colours are **not ours to choose**. The MTA specifies them, they are on
every station sign in the system, and a New Yorker reads the bullet before the
letter. Tailwind's `bg-red-600` is an approximation of the 1/2/3 red that a daily
rider can tell is wrong, so the hex values are the authority's own (`#EE352E`,
`#00933C`, `#0039A6`, `#FF6319`, `#FCCC0A`, `#6CBE45`, `#996633`).

This is the one place raw hex is correct: the values are external standards, not
design decisions, and mapping them through our tokens would corrupt them.

It also used to live twice, and the copies had drifted — the L was `ink-soft` in
one file and `neutral-500` in the other. If a bullet is needed anywhere else,
import it; do not re-declare the map.

## Radius and spacing

Nothing rounder than 4px; filed paper is cut square. Scale is overridden in the
Tailwind config so `rounded-lg` resolves to 4px and `rounded-sm` to 2px.

`rounded-full` survives in the scale but is reserved for things that are
genuinely circular in the world: the subway bullet and the tone dot on a panel
header. Tab pills and filter chips are `rounded-sm` like everything else.

Spacing base unit **4px**. Sections `p-6`, controls `h-8`, gaps 2/3/4.

## Loading states

Placeholders **breathe** (`@keyframes breathe`, opacity 1 → 0.45), never shimmer.
A highlight sweeping across a legal document reads as decoration. Use the
`.placeholder` class; stagger with `animationDelay` and vary widths, because
identical bars read as a template rather than a document.

Covered:

- `ReportSkeleton` — the stamped sheet, verdict block, favour/against split and
  section stack, in the shape they arrive in.
- `AddressAutocomplete` — three placeholder rows inside the listbox while
  fetching, plus three quiet pulsing dots inside the field. No spinners.
- `CompareTable` — per-cell placeholders.
- `SavedView` / `SaveButton` — gated on `useShortlist().ready`.

**Unread is not empty.** Anything backed by localStorage returns `ready: false`
until the first read lands. Showing "nothing saved yet" during hydration tells
someone with twelve saved buildings that they have none.

## The report rail

`.report-rail` goes sticky only above `min-height: 800px`. Sticky travel is
bounded by the column beside it, so a rail taller than the gap between header and
footer gets dragged off the top and then jumps back the moment a panel expands.

The governing condition, which is content-independent:

```
railHeight ≤ viewportHeight − contentBelowGrid − stickyOffset
```

Keep the rail near 315px. If you add anything to it, re-measure — the margin at
1280×800 is about 28px.

## Rhythm

Eleven collapsed rows of identical height, dot, title and chevron is a monotone,
and it asserts something false: that every section weighs the same.

`Panel` takes `weight="appendix"` for the sections that qualify the record rather
than report it — "What we don't know" and "Where this comes from". They sit on
`paper-sunk`, at `py-3` with a `text-sm` title, and **no tone dot**, because a
grey dot that never changes colour is ornament. Rhythm comes from meaning, never
from varying sizes for visual interest.

## One focal point

The verdict headline is the answer someone opened the report to get. The score
supports it and already has a full section and a rail entry of its own, so it
sits at `1.75rem` against the headline's `2.5rem`. It was `text-4xl` — close
enough that the eye had to choose between two things, which is a parking lot.

## Motion

Entrance animation is **transform only**, never opacity. Browsers freeze
animation timelines in backgrounded tabs, and a frozen animation sits at its 0%
keyframe, so anything starting at `opacity: 0` stays invisible for as long as the
tab is backgrounded. This cost us a permanently blank score once. `.rise` and
`.stamp` are transform-only for this reason.

## Contract note

`ViolationRecord.violationClass` admits `A | B | C | I`. HPD issues four classes
and Class I is 805,031 rows in the corpus; the scoring package modelled it from
the start and the contract was the piece that had not caught up. A schema that
admits only A/B/C rejects real records.

## Checks that keep failing if you stop looking

- Grammar on singular counts. "1 of them are past the deadline" shipped once.
- Column headers in mono uppercase are wide. "CLASS" did not fit a 48px column
  and collided with the next header; it is `sr-only` now.
- Long labels beside a fixed-width bar wrap and ragged the whole column. Use
  `formatOverrunShort` in table cells, the long form in `aria-label`.
- A token defined and never applied is a decision that did not land. `note` sat
  unused for a full pass. Grep the palette before calling a system finished.
- Anything declared twice will drift. It did with the subway map.
- Copy goes stale behind the data. `/how-it-works` said violations come in three
  classes long after Class I was 805,031 rows in the corpus. When the contract
  changes, grep the prose.
- Every interactive element needs hover, active and disabled — including the
  disabled hover, so a dead button does not light up. The primary submit in
  `SearchBox` shipped with only a disabled state and felt inert until it
  navigated.
