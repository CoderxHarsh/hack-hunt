# HackHunt — project context

Three pages: `/` lists every open hackathon from Devpost, MLH, Devfolio, Unstop, HackerEarth and Hack2skill, sorted by deadline, with filters and a three.js globe hero; `/companies` shows company/government programs that register on their own sites (open now, or when they usually open); `/tracker` is the user's application board (Saved → Registered → Team ready → Submitted → Won / Not selected / Dropped, with notes). Plus a public JSON API. There is no database and no login: data is scraped live from unofficial endpoints and cached; the tracker lives in localStorage.

The owner writes in Hinglish. Reply in Hinglish unless asked otherwise.

## Commands

```bash
npm install
npm run dev                    # live data, http://localhost:3000
HACKHUNT_MOCK=1 npm run dev    # fixtures only, no network (PowerShell: $env:HACKHUNT_MOCK=1; npm run dev)
npm test                       # tsx tests/run.ts — 31 tests: adapters (fixtures), finalize/merge, geo, filters, format, paging, tracker
npx tsc --noEmit               # typecheck
npm run build                  # Next production build
```

There is no ESLint, Prettier or CI yet. Git repo on `main` (see Decisions for commit rules).

## Stack

- Next.js 16 (App Router), React 19, TypeScript strict, path alias `@/*` → project root
- `cheerio` for the MLH HTML page only
- Plain CSS in `app/globals.css` (no Tailwind). Geist + Geist Mono via `next/font/google` (self-hosted) in `app/layout.tsx`
- `three` for the hero globe only, loaded with `next/dynamic` (`ssr: false`) so it never blocks the list
- Tests: a small hand-written runner in `tests/run.ts` (no Jest/Vitest)
- Deployed on Vercel: https://hack-hunt-nine.vercel.app/ from GitHub `CoderxHarsh/hack-hunt` (public), branch `main`. Every push to `main` redeploys.

## Layout

```
app/layout.tsx                 metadata, next/font, favicon, skip link, <SiteNav/> on every page
app/page.tsx                   server component, ISR 30 min: loads the feed, renders <Explorer initialFeed renderedAt/> + events JSON-LD
app/tracker/page.tsx           renders <Tracker/>
app/companies/page.tsx         server component, ISR 30 min: <Companies/> with only the program events
app/robots.ts, app/sitemap.ts  robots.txt (blocks /api/ and /tracker) and sitemap (/, /companies)
app/opengraph-image.tsx        1200x630 share card (next/og)
data/company-programs.json     company/government programs (hand-researched, sources inside)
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
lib/programs.ts                programs as pure functions: programMatches, programEvents (open editions → rows),
                               attachPrograms (tag listings, add company site as alternate), nextOpening, programViews
lib/programs-data.ts           server-only loader for the JSON (keeps it out of client bundles)
lib/sources/hack2skill.ts      Hack2skill adapter
lib/page-feed.ts               loadPageFeed(): feed for ISR pages (throws on an empty feed so the last good page stays)
lib/seo.ts                     SITE_URL (env NEXT_PUBLIC_SITE_URL, default the Vercel URL), eventsJsonLd()
lib/tracker.ts                 tracker state as pure functions: STAGES, track/setStage/setNotes/untrack, refreshFromFeed,
                               migrateLegacy (old hh:saved/hh:applied), parseState/mergeStates (backup import), timeline
components/useTracker.ts       localStorage "hh:tracker" + useSyncExternalStore hook (syncs across tabs)
components/useNow.ts           clock that ticks every minute and on tab focus
components/SiteNav.tsx         sticky nav: Explore / My applications (count)
components/Explorer.tsx        list page: hero (h1, search, CountUp stats, globe), filters panel, list, paging (40), footer
components/Row.tsx             one row: countdown, thumb, facts, prize, Apply (+ "or apply on"), stage menu, bookmark, calendar
components/Tracker.tsx         /tracker: pipeline counts, 5-column board, drag-and-drop, notes, export/import
components/Companies.tsx       /companies: open-now and coming-up program cards, region and hiring filters, track
components/CountUp.tsx         hero numbers counting up once
components/globe/              Globe.tsx (three.js), points.ts (event → lon/lat), land.ts (coastlines from the design kit)
tests/fixtures/*               saved real API responses (JSON) and an MLH HTML sample
```

## Data model rules

- `Hackathon.id` is `<source>-<native id>` (MLH: slug of title + year). Tracker items store every id an event was seen under (`TrackedItem.ids`) and are matched with `findItem()`, so changing an id format orphans users' tracker items: don't.
- The tracker keeps a `Snapshot` of each event, so it still shows events that have closed and left the feed. `refreshFromFeed()` updates snapshots when the feed loads. Storage is versioned (`version: 1`); `parseState()` validates and drops bad items one by one (and any non-http link).
- `deadline` means different things per source. Keep this in mind for sorting and labels:

| Source | `deadline` is | `status` from | Notes |
|---|---|---|---|
| Devpost | inside the last day: fetch time + `time_left_to_submission` ("about 9 hours left", snapped to 15 min); otherwise end date 23:59 UTC. Always `deadlineApprox` | `open_state` | `allDay: true`. Location is free text, country inferred by `lib/geo.ts`. No team size |
| Devfolio | `reg_ends_at` (fallback `starts_at`) | always `open` (API filter) | private + non-HACKATHON types dropped |
| Unstop | `end_regn_dt` (fallback `end_date`) | `regn_open` | prizes summed per currency, INR shown as ₹ |
| HackerEarth | event end | `ONGOING` → open | usually only 1–2 hackathons |
| MLH | event **start** date (no registration deadline exists) | always `upcoming` | HTML scrape, year from season heading. Countries are 2-letter codes |
| Hack2skill | `registrationEnd` | `upcoming` until `registrationStart` | One endpoint, no pagination. Company-sponsored "flagship" + college "community" events. No organiser, location, prize or event dates. Bootcamps/workshops/webinars filtered out by title. Registration count only when not `isHidden` |

- `prizeUSD` is only for sorting and the "cash prize" filter. The FX table in `lib/util.ts` is hardcoded; `toUSD()` returns `undefined` for a currency it has no rate for.
- Yes/no facts `soloAllowed`, `beginnerFriendly`, `freeEntry`, `hasCashPrize` are tri-state: `undefined` = the platform doesn't say. Adapters must only set `false` when the platform explicitly says no. `applyFilters()` returns `{ sure, unsure }`; unsure rows carry which facts are unknown and the UI shows them under "Might also match" with a "check the event page" note.
- India defaults live in `lib/format.ts`: `TIME_ZONE = "Asia/Kolkata"` for every real timestamp (calendar-only `allDay` dates stay in UTC so the day doesn't shift), `fullDateTime()` adds "IST". Prizes render through `prizeView()`: rupees as given, anything else as "≈ ₹X lakh/crore" with the original below, using `INR_PER_USD`. `prizeText` / `prizeUSD` / `prizeCurrency` always come from the same listing.
- Countries: `finalize()` runs `normalizeCountry()` / `inferCountry()` (`lib/geo.ts`) so every event has one spelling ("India", never "IN"). Add new places to the right tier in `geo.ts` (country > region > city); leave ambiguous names out.
- Cross-listed events: `mergeDuplicates()` (`lib/aggregate.ts`) groups listings whose `eventKey()` (title without a trailing year) matches **and** any of their dates are within 10 days. The richest listing (not MLH if possible) is the main row, its empty fields are filled from the others, and the others go in `alternates`. Always use `sourcesOf(h)` / `idsOf(h)` / `hasMark()` (`lib/types.ts`) rather than `h.source` / `h.id` when filtering by platform or checking marks.
- `finalize()` is shared by the live feed, mock feed and tests. It drops every event where `isClosed()` (`lib/status.ts`) is true: deadline, else end date, in the past.
- Statuses are only `open` and `upcoming`. There is no "ongoing"/"Live": an event you can't join any more is removed. The client re-runs `isClosed()` every minute (`components/useNow.ts`) because the cached feed can be ~2h old.
- `lib/status.ts` must stay client-safe. Never import `lib/aggregate.ts` from components (it pulls in cheerio and the fetchers).

## Server rendering rules (don't break hydration)

`/` and `/companies` render on the server (ISR, `revalidate = 1800`) and hydrate in the browser. The first client render must produce exactly the server's HTML:
- Time: components take `renderedAt` from the page and pass it to `useNow(renderedAt)`; the real clock starts after hydration. Never call `Date.now()` / `new Date()` while rendering a client component.
- Dates and numbers: use `shortDate`, `fullDateTime`, `monthYear`, `groupIN` from `lib/format.ts` (plain arithmetic in IST). No `toLocaleString` / `Intl` in anything that renders: ICU differs between Node and browsers.
- Browser-only state (localStorage tracker, URL filters, the globe) starts empty/default on both sides and fills in after mount (`useSyncExternalStore` server snapshot, `useEffect`, `next/dynamic` with `ssr: false`).
- Numbers in the server HTML don't animate (`CountUp animate={false}`).
- Don't pass `cache: "no-store"` to fetch in `lib/util.ts`: it turns the ISR pages dynamic. Freshness comes from the feed memo and `revalidate`.
- JSON-LD goes through `eventsJsonLd()`, which escapes `<` (titles come from third parties).
- Check for hydration errors with headless Chrome reading the console (a dev server shows full mismatch messages); no errors on `/`, `/companies` and a filtered URL as of 2026-12-04.

## Company programs (data/company-programs.json)

- One entry per recurring program. Every fact needs a source URL (`source`, `perksSource`); prefer the official page, and say "third-party" in `lastEdition` when it isn't. Never guess perks: leave `perks: []` when no source states them. A perk only from a blog gets a `perksNote` starting "Reported:".
- `opensIn` = months registration ran in past editions. `current` = an edition open right now (deadline, `deadlineApprox` when no time is published, optional `applyUrl`); remove it or let the deadline pass when it closes.
- `match` rules are lowercase phrases that must all appear in a listing's title/organiser; add `exclude` for look-alikes (SIH's college "internal" rounds). Test new rules in `tests/run.ts`.
- A program is "open" when any live listing matches it or `current` is set; otherwise "coming up" with `nextOpening()`.
- Programs left out on 2026-12-04 because they couldn't be verified: Walmart Sparkathon (official pages 404, no 2026 edition found), Uber HackTag, Société Générale Brainwaves. Re-check before adding.
- Update `checkedAt` when you re-research. Tracker items for a program use the id `company-<program id>`, and every matching listing carries that id as an alternate, so a program saved before it opens links up when it does. Don't rename program ids.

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
- ✅ **F6** Saved/Applied items vanished once the event ended. The tracker keeps a snapshot, so they stay.

Caching and reliability
- ✅ **C1** A partial failure (one source down) is cached as long as a full success (1h memo, 1h CDN + 24h stale).
- ✅ **C2** Page-level fetch errors inside an adapter are swallowed (`.catch(() => [])`); the source reports `ok: true` with fewer events.
- ✅ **C3** Devpost is capped at 30 pages (270 events), Unstop at 12, Devfolio at 10, with no signal when the cap is hit.

Frontend, SEO, performance
- ✅ **P1** `/` is a static shell; all content loads after a client fetch. No hackathons in the HTML (SEO, slow first paint). (Now ISR with the first 40 rows in the HTML.)
- ✅ **P2** Google Fonts loaded with `<link>` instead of `next/font`.
- ✅ **P3** No OG image, sitemap or robots.txt.
- ✅ **P4** Countdown does not tick; `en-IN` locale is hardcoded for all dates. (Countdown ticks every minute; IST is now deliberate, see Decisions.)
- ✅ **P5** Small: unused `<Suspense>`, dead `"__online"` branch, footer grammar, tablist, placeholder UA URL in `lib/util.ts`.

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

Phase 2, application tracker: ✅ done 2026-12-04. `/tracker` page, full stages, notes, backup export/import, migration from the old Saved/Applied lists.

Phase 3, UI polish: ✅ done 2026-12-04. Dark "build night" design, three.js globe hero, entrance motion, hover layer, View Transitions on the board. `next/font` (P2).

Company hackathons (2026-12-04): ✅ Step 1 Hack2skill source. ✅ Step 2 watchlist of 19 programs, `/companies`, "Coming up", perks filters, tracking before a program opens. ⏳ Step 3 daily checker (GitHub Action: fetch each program page, headless browser for JS pages, Claude API to read status/deadline/perks, commit the JSON, open an issue for broken links): waiting on the owner's OK for an Anthropic API key. ⏳ Step 4 weekly discovery of new programs: results go to a GitHub PR/issue for the owner to approve, never straight to the site.

SEO (2026-12-04): ✅ `/` and `/companies` server-rendered with ISR, JSON-LD events, canonical/OG/Twitter tags, share image, robots.txt, sitemap. ✅ Google Search Console verified (2026-12-04, URL-prefix property, HTML-file method) and sitemap submitted. Keep `public/google0804fe33fed3d3de.html`: deleting it removes the verification. If the site moves to its own domain, set `NEXT_PUBLIC_SITE_URL` and add the new domain as a new property.

Next (not started): ESLint (T1), theme normalisation (F2), MLH deadline wording (F5), deadline reminders (asked about, not chosen yet).

## Design rules (Phase 3)

Direction from the `design-taste-frontend` skill, adapted to an app (it is built for landing pages; its one-section-per-screen layout and finish gate were deliberately not applied, because the list has to be usable right under the hero).
- Palette `soot-pale-lime` (bg #0f0f0f, surface #1a1a1a, accent #dafa9c on #0f0f0f ink) and Geist / Geist Mono, dealt for a developer tool. Tokens are at the top of `globals.css`; use them, never new colours. Coral `--hot` = closes within 3 days, amber `--soon` = within 7. No violet.
- Motion: the hero/tracker heading rises line by line once on load (`[data-enter]`, `.line`, `.enter-up`), numbers count up once, the globe turns. Hover only on fine pointers: buttons step up 1px and press to scale .985, cards lift 2px, nav underline draws. Nothing fades in on scroll. Everything rests under `prefers-reduced-motion`.
- The globe is the page's one effect: one WebGL context, lazy-loaded, stops off screen and in background tabs, has a pause button, a still frame under reduced motion and a CSS still without WebGL. Don't add a second canvas effect.
- Tap targets 40-44px, focus ring 2px lime. Check 1440, 1024, 768 and 390 wide.
- Screenshots without a browser extension: `node ~/.claude/skills/design-taste-frontend/scripts/shoot.mjs --url http://localhost:<port>/ --w 1440 --h 900 --wait 5000 --out shots/x.png --profile .taste-skill/chrome-shoot --no-tiles` (`shots/` and `.taste-skill/` are git-ignored).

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
- **Hosting:** local only for now, not deployed. (Superseded: see the 2026-12-04 deploy entry below.)

2026-12-04 (tracker and polish):
- **Tracker:** full stages (Saved, Registered, Team ready, Submitted, then Won / Not selected / Dropped), notes on every event, its own page `/tracker`. Reminders were not asked for, so none (the row's Google Calendar button covers deadlines).
- **Tracker backup:** export/import JSON, because localStorage is the only copy. Import merges; the newer copy of an event wins.
- **UI:** polish with three.js and motion, inspired by motion-design sites. Done as a dark theme with a data-driven globe (real events as points).
- **Deploy:** the owner deploys it themselves after the polish.
- **Design gate:** the skill's finish gate ended `GATE: OPEN 39`; the open FAILs are landing-page structure rules (one section per screen, exact-height hero, `.wrap`, equal row heights) and checker false positives (three.js library shaders, CSS entrance instead of the kit's script). The owner chose to ship as is. Don't restructure the list page to satisfy them.
- **Deployed** 2026-12-04 to https://hack-hunt-nine.vercel.app/ (Vercel, from the public GitHub repo `CoderxHarsh/hack-hunt`). All five sources load from Vercel's servers.

2026-12-04 (company hackathons):
- **Company programs:** the starter list is fine (19 verified programs, not the ~30 first mentioned: unverified ones were left out). Show programs that aren't open yet in a "Coming up" section.
- **New programs found automatically are published only after the owner approves them** (PR or issue), never straight to the site.
- **Hack2skill** added as a platform source.
