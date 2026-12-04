# HackHunt — project context

A single page that lists every open hackathon from Devpost, MLH, Devfolio, Unstop and HackerEarth, sorted by deadline, with filters, a Saved/Applied list (localStorage) and a public JSON API. There is no database and no login. Data is scraped live from unofficial endpoints and cached.

The owner writes in Hinglish. Reply in Hinglish unless asked otherwise.

## Commands

```bash
npm install
npm run dev                    # live data, http://localhost:3000
HACKHUNT_MOCK=1 npm run dev    # fixtures only, no network (PowerShell: $env:HACKHUNT_MOCK=1; npm run dev)
npm test                       # tsx tests/run.ts — 28 tests: adapters (fixtures), finalize/merge, geo, filters, format, paging
npx tsc --noEmit               # typecheck
npm run build                  # Next production build
```

There is no ESLint, Prettier or CI yet. Git repo on `main` (see Decisions for commit rules).

## Stack

- Next.js 16 (App Router), React 19, TypeScript strict, path alias `@/*` → project root
- `cheerio` for the MLH HTML page only
- Plain CSS in `app/globals.css` (no Tailwind). Fonts come from Google Fonts via `<link>` in `app/layout.tsx`
- Tests: a small hand-written runner in `tests/run.ts` (no Jest/Vitest)
- Deploy target: Vercel (see README)

## Layout

```
app/layout.tsx                 metadata, fonts, inline SVG favicon
app/page.tsx                   renders <Explorer/> (the page is static; all data is fetched on the client)
app/api/hackathons/route.ts    GET → FeedResponse. force-dynamic, CORS *. CDN cache 1h (+1h stale) when complete, 10 min when a source failed/partial (`isDegraded`)
lib/geo.ts                     country codes/aliases + inferring a country from free-text locations
lib/status.ts                  closesAt()/isClosed(), shared by server and client
lib/types.ts                   Hackathon, FeedResponse, SourceReport, SOURCE_NAMES
lib/sources/<name>.ts          one adapter per platform: fetchX() + a pure normalizeX()/parseX() that tests call
lib/aggregate.ts               FETCHERS map, finalize() (drop ended, recompute status, dedupe, sort), in-memory memo (1h)
lib/filters.ts                 Filters type, URL <-> filters, applyFilters() + sorting, country aliases
lib/format.ts                  countdown(), dates, team label, Google Calendar link
lib/util.ts                    fetch helpers (15s timeout, custom UA), pool(), rough FX table toUSD(), string helpers
lib/mock.ts                    builds a feed from tests/fixtures for HACKHUNT_MOCK=1
components/Explorer.tsx        the whole client UI: filters panel, tabs, list, paging (40 at a time), footer
components/Row.tsx             one hackathon row: countdown, thumb, facts, prize, Apply/Save/Applied/Calendar
tests/fixtures/*               saved real API responses (JSON) and an MLH HTML sample
```

## Data model rules

- `Hackathon.id` is `<source>-<native id>` (MLH: slug of title + year). Saved/Applied marks in localStorage (`hh:saved`, `hh:applied`) are keyed by this id, so changing an id format loses users' marks.
- `deadline` means different things per source. Keep this in mind for sorting and labels:

| Source | `deadline` is | `status` from | Notes |
|---|---|---|---|
| Devpost | inside the last day: fetch time + `time_left_to_submission` ("about 9 hours left", snapped to 15 min); otherwise end date 23:59 UTC. Always `deadlineApprox` | `open_state` | `allDay: true`. Location is free text, country inferred by `lib/geo.ts`. No team size |
| Devfolio | `reg_ends_at` (fallback `starts_at`) | always `open` (API filter) | private + non-HACKATHON types dropped |
| Unstop | `end_regn_dt` (fallback `end_date`) | `regn_open` | prizes summed per currency, INR shown as ₹ |
| HackerEarth | event end | `ONGOING` → open | usually only 1–2 hackathons |
| MLH | event **start** date (no registration deadline exists) | always `upcoming` | HTML scrape, year from season heading. Countries are 2-letter codes |

- `prizeUSD` is only for sorting and the "cash prize" filter. The FX table in `lib/util.ts` is hardcoded; `toUSD()` returns `undefined` for a currency it has no rate for.
- Yes/no facts `soloAllowed`, `beginnerFriendly`, `freeEntry`, `hasCashPrize` are tri-state: `undefined` = the platform doesn't say. Adapters must only set `false` when the platform explicitly says no. `applyFilters()` returns `{ sure, unsure }`; unsure rows carry which facts are unknown and the UI shows them under "Might also match" with a "check the event page" note.
- India defaults live in `lib/format.ts`: `TIME_ZONE = "Asia/Kolkata"` for every real timestamp (calendar-only `allDay` dates stay in UTC so the day doesn't shift), `fullDateTime()` adds "IST". Prizes render through `prizeView()`: rupees as given, anything else as "≈ ₹X lakh/crore" with the original below, using `INR_PER_USD`. `prizeText` / `prizeUSD` / `prizeCurrency` always come from the same listing.
- Countries: `finalize()` runs `normalizeCountry()` / `inferCountry()` (`lib/geo.ts`) so every event has one spelling ("India", never "IN"). Add new places to the right tier in `geo.ts` (country > region > city); leave ambiguous names out.
- Cross-listed events: `mergeDuplicates()` (`lib/aggregate.ts`) groups listings whose `eventKey()` (title without a trailing year) matches **and** any of their dates are within 10 days. The richest listing (not MLH if possible) is the main row, its empty fields are filled from the others, and the others go in `alternates`. Always use `sourcesOf(h)` / `idsOf(h)` / `hasMark()` (`lib/types.ts`) rather than `h.source` / `h.id` when filtering by platform or checking marks.
- `finalize()` is shared by the live feed, mock feed and tests. It drops every event where `isClosed()` (`lib/status.ts`) is true: deadline, else end date, in the past.
- Statuses are only `open` and `upcoming`. There is no "ongoing"/"Live": an event you can't join any more is removed. The client re-runs `isClosed()` every minute (`useNow` in `Explorer.tsx`) because the cached feed can be ~2h old.
- `lib/status.ts` must stay client-safe. Never import `lib/aggregate.ts` from components (it pulls in cheerio and the fetchers).

## Adding or fixing a source

1. Put a fresh real response in `tests/fixtures/`.
2. Keep parsing in a pure exported function so `tests/run.ts` can test it without network. `fetchX()` returns `SourceResult` (`{ items, warnings }`); use `fetchPaged()` (`lib/util.ts`) for paginated APIs so failed pages and the page cap end up in `warnings`. Only throw when nothing at all could be read.
3. Add the fetcher to `FETCHERS` (`lib/aggregate.ts`) and the id to `SourceId` / `SOURCE_NAMES` (`lib/types.ts`), and to `lib/mock.ts`.
4. Run `npm test` and `npx tsc --noEmit`.

## Known issues (audit of 2026-12-04)

Verified against live data that day (385 events: Devpost 159, Unstop 182, MLH 22, Devfolio 21, HackerEarth 1). IDs are used in the plan; mark them done here when fixed.

Wrong data shown to users
- ✅ **B1** `finalize()` flips an `open` event whose deadline has passed to `ongoing`, and the UI shows it as "Happening now". A registration-closed event that has not started gets listed as live.
- ✅ **B2** `countdown()` shows "Live / happening now" whenever the deadline is in the past (`lib/format.ts`), for every source.
- ✅ **B3** The feed can be up to ~25h old (CDN `s-maxage=3600` + `stale-while-revalidate=86400`, plus the 1h memo), and the client never re-checks deadlines, so expired events stay visible.
- ✅ **B4** Dedupe used only the normalised title, so a same-named event in another season could merge, "HoyaHacks 2027" vs "HoyaHacks" did not, and the losing listing's apply link was lost. (Re-checked: the 8 merges seen on 2026-12-04 were all the same event; platforms just report different dates.)
- ✅ **B5** Devpost never sets `country` (64 in-person/hybrid events, 0 with a country), so the country filter hides every Devpost offline event.
- ✅ **B6** Devpost deadlines are forced to 23:59 UTC. The real deadline can be hours off, which also affects the countdown and the calendar link.

Filters and data quality
- ✅ **F1** "Unknown" is treated as "no": Solo only works for Unstop/Devfolio (the only sources with `teamMin`), Beginner only for Devpost, Free entry only for Devfolio/Unstop.
- **F2** Themes are not normalised across sources (different names for the same theme), and MLH/HackerEarth have none. A theme from the URL that is not in the top-40 list shows a blank select.
- ✅ **F3** Countries mix full names and codes; aliases cover only ~20 codes.
- ✅ **F4** `toUSD()` uses rate 1 for unknown currencies; Devpost prize parsing strips all non-digits, so text with two numbers becomes one big number.
- **F5** MLH `deadline` is the start date, so sorting by deadline mixes registration deadlines with start dates.
- **F6** Saved/Applied items vanish once the event ends (to fix in the Phase 2 tracker). ✅ Fixed: marks no longer get lost when the main listing switches source.

Caching and reliability
- ✅ **C1** A partial failure (one source down) is cached as long as a full success (1h memo, 1h CDN + 24h stale).
- ✅ **C2** Page-level fetch errors inside an adapter are swallowed (`.catch(() => [])`); the source reports `ok: true` with fewer events.
- ✅ **C3** Devpost is capped at 30 pages (270 events), Unstop at 12, Devfolio at 10, with no signal when the cap is hit.

Frontend, SEO, performance
- **P1** `/` is a static shell; all content loads after a client fetch. No hackathons in the HTML (SEO, slow first paint).
- **P2** Google Fonts loaded with `<link>` instead of `next/font`.
- **P3** No OG image, sitemap or robots.txt.
- ✅ **P4** Countdown does not tick; `en-IN` locale is hardcoded for all dates. (Countdown ticks every minute; IST is now deliberate, see Decisions.)
- **P5** Small: unused `<Suspense>` in `page.tsx`, dead `"__online"` country branch in `applyFilters`, footer grammar for 3+ failed sources, placeholder UA URL in `lib/util.ts`, tablist without tabpanels.

Tooling
- **T1** No ESLint/Prettier, no CI. (Git repo initialised 2026-12-04.)
- ✅ **T2** Tests cover adapters and `finalize` only; nothing for `filters.ts` or `format.ts`.

## Roadmap

One commit per step. Run `npm test`, `npx tsc --noEmit` and `npm run build` before each commit.

Phase 1, data bugs: ✅ done 2026-12-04 (commits 53c034a → the "Add tests for filters and formatting" commit).
1. Closed events out (B1, B2, B3): `finalize()` drops events whose registration deadline has passed. Remove the `ongoing` status and the "Happening now" chip. The client re-checks expiry on every render and when the tab regains focus. `countdown()` never says "Live". CDN `stale-while-revalidate` goes down from 24h to 1h.
2. Merge cross-listed events (B4, F6): match on title **and** dates within ±7 days. Merged row gets `alternates: {source, url}[]` and an "Apply on …" picker. Saved/Applied marks also match alternate ids, so they survive a source switch.
3. Unknown ≠ no (F1, B5, B6): `soloAllowed / beginner / freeEntry` become `true | false | undefined`. Filters keep unknown events with a "check on event page" note. Devpost country is inferred from the location text (Indian cities/states plus country names); otherwise unknown with a note. Devpost deadline gets refined from `time_left_to_submission` ("about 9 hours left") and is marked approximate.
4. India defaults and prizes (F3, F4): dates in `Asia/Kolkata`, prizes shown in ₹ (original currency in a tooltip), Devpost prize parser reads only the first amount, unknown currency means no USD value (not rate 1), more country aliases.
5. Reliability (C1, C2, C3): sources report `partial` when a page fails or the page cap is hit. Partial feeds are cached for 10 minutes, not an hour. The footer says which source is incomplete.
6. Tests for all of the above, plus `filters.ts` and `format.ts` (T2).

Phase 2, application tracker: details pending (see Decisions).

Phase 3: render the first page of results on the server (P1), `next/font` (P2), OG image, sitemap and robots (P3), small cleanups (P4, P5), ESLint (T1).

## Decisions

Record product decisions here as they are made (date, decision, why).

2026-12-04 (answers to the first audit):
- **Order:** data bugs first (B*, F*, C*). Then application tracking, then SEO/perf/tooling.
- **Application tracking is a product feature.** Users should be able to track their applications on the site, not just tick "Applied". Data stays in localStorage for now (no login). Details still to be decided.
- **Audience: India for now.** Show dates in IST (`Asia/Kolkata`) and amounts in ₹ (with the original currency where it differs).
- **Closed events are removed.** Once registration has closed, the event leaves the list (server and client both check). No "Live" or "Happening now" for events you can no longer join.
- **Same event on several platforms:** show one row and let the user pick where to apply (for example "Apply on Devfolio / Unstop").
- **Unknown values are shown, not hidden.** If a filter field is unknown for an event (solo allowed, beginner, free entry, exact deadline time), keep the event in results with a note telling the user to check on the event page.
- **Git:** repo initialised on `main`. Commits are authored only by the user's own git identity. Never add a Claude `Co-Authored-By` line or a "Generated with Claude Code" line.
- **Hosting:** local only for now, not deployed.
