# HackHunt

Every open hackathon in one list: online and in person, from **Devpost, MLH, Devfolio, Unstop, HackerEarth and Hack2skill**, sorted by deadline, with filters and a direct Apply link on each one.

## Features

- Big deadline countdown on each row (red when 3 days or less are left, amber when 7 days or less)
- Only events you can still get into: once registration closes, the event leaves the list
- Filters: online / in person / hybrid, country, status (registrations open, opens soon), deadline window, theme, cash prize, solo allowed, beginner friendly, free entry, hide invite-only, platform
- Sort by deadline, start date, biggest prize (converted to approximate USD) or most registrations
- **My applications** (`/tracker`): a board from Saved → Registered → Team ready → Submitted → Result (won, not selected, dropped), with notes on every event, drag-and-drop between stages and a stage menu on each row of the list. Stored in the browser's localStorage (no login); Export / Import backup as JSON
- **Company hackathons** (`/companies`): programs that companies and the government run on their own sites (Google, Microsoft, JPMorgan, Flipkart, Infosys, TCS, Amazon, Samsung, ISRO, NASA and more, 19 to start). Open ones join the main list; the rest show when they usually open, and can be saved to the tracker before they do. Perks (interview, PPI, internship) are shown with their source, and the list can be filtered to events known to lead to an interview
- The same event listed on several platforms is one row with "Apply on …" links for each
- Dates in IST, prizes in rupees (original currency shown beside it); details a platform doesn't publish are shown as "check the event page" instead of hiding the event
- Hero globe (three.js, lazy-loaded): every in-person event is a point, events closing within 3 days glow coral, online events orbit as a ring
- Add any deadline to Google Calendar in one click
- Filters live in the URL, so you can share a link like `/?modes=online&cashOnly=1&within=7`
- Public JSON API at `/api/hackathons` (CORS enabled)
- Search-friendly: the list and the company programs are rendered on the server (refreshed every 30 minutes), with schema.org Event data, a share image, sitemap and robots.txt

## Run locally

```bash
npm install
npm run dev            # live data → http://localhost:3000
HACKHUNT_MOCK=1 npm run dev   # offline sample data, for UI work
npm test               # 31 tests: adapters (real API samples), merging, filters, formatting, tracker
```

## Deploy (Vercel, free)

1. Push this folder to a GitHub repo.
2. Go to vercel.com → **Add New → Project** → import the repo → **Deploy**. No env vars needed.
3. Optional: you can also run `npx vercel` from the folder.

Data is cached at the CDN for 1 hour (`s-maxage=3600, stale-while-revalidate`), so every source is hit at most about once an hour no matter how many people use the site.

## How it works

```
lib/sources/*.ts   one adapter per platform → normalised Hackathon objects
lib/aggregate.ts   runs all adapters in parallel, drops ended events, removes duplicates
app/api/hackathons the cached JSON endpoint
components/        the client UI: Explorer (list + filters), Row, Tracker board, globe/ (three.js hero)
lib/tracker.ts     tracker state as pure functions (stages, notes, backup merge)
data/company-programs.json   the company/government programs, researched by hand (see CLAUDE.md before editing)
lib/programs.ts    matching listings to programs, open editions, "usually opens"
```

Endpoints used (all public, unauthenticated):

| Source | Endpoint |
|---|---|
| Devpost | `devpost.com/api/hackathons?status[]=open&status[]=upcoming&page=N` |
| Devfolio | `api.devfolio.co/api/hackathons?filter=application_open&page=N` |
| Unstop | `unstop.com/api/public/opportunity/search-result?opportunity=hackathons&oppstatus=open` |
| HackerEarth | `hackerearth.com/chrome-extension/events/` |
| MLH | HTML of `mlh.com/seasons/<season>/events` (parsed with cheerio) |
| Hack2skill | `hack2skill.com/api/v1/innovator/public/event/list?page=1` (flagship and community events, one page) |

These are unofficial endpoints, so any of them can change. If one breaks, the others still load, and the footer says which source failed. Fix the matching file in `lib/sources/` and add a fixture to `tests/fixtures/`.

### Adding a source

Write `lib/sources/<name>.ts` that returns `Hackathon[]`, add it to `FETCHERS` in `lib/aggregate.ts`, and add its name to `SourceId` / `SOURCE_NAMES` in `lib/types.ts`.
