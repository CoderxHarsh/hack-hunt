# HackHunt

Every open hackathon in one list: online and in person, from **Devpost, MLH, Devfolio, Unstop and HackerEarth**, sorted by deadline, with filters and a direct Apply link on each one.

## Features

- Big deadline countdown on each row (red when 3 days or less are left, amber when 7 days or less)
- Only events you can still get into: once registration closes, the event leaves the list
- Filters: online / in person / hybrid, country, status (registrations open, opens soon), deadline window, theme, cash prize, solo allowed, beginner friendly, free entry, hide invite-only, platform
- Sort by deadline, start date, biggest prize (converted to approximate USD) or most registrations
- **Saved** and **Applied** tabs (stored in your browser's localStorage, no login needed)
- Add any deadline to Google Calendar in one click
- Filters live in the URL, so you can share a link like `/?modes=online&cashOnly=1&within=7`
- Public JSON API at `/api/hackathons` (CORS enabled)

## Run locally

```bash
npm install
npm run dev            # live data → http://localhost:3000
HACKHUNT_MOCK=1 npm run dev   # offline sample data, for UI work
npm test               # adapter tests against real API samples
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
components/        the client UI (filters, rows, saved/applied)
```

Endpoints used (all public, unauthenticated):

| Source | Endpoint |
|---|---|
| Devpost | `devpost.com/api/hackathons?status[]=open&status[]=upcoming&page=N` |
| Devfolio | `api.devfolio.co/api/hackathons?filter=application_open&page=N` |
| Unstop | `unstop.com/api/public/opportunity/search-result?opportunity=hackathons&oppstatus=open` |
| HackerEarth | `hackerearth.com/chrome-extension/events/` |
| MLH | HTML of `mlh.com/seasons/<season>/events` (parsed with cheerio) |

These are unofficial endpoints, so any of them can change. If one breaks, the others still load, and the footer says which source failed. Fix the matching file in `lib/sources/` and add a fixture to `tests/fixtures/`.

### Adding a source

Write `lib/sources/<name>.ts` that returns `Hackathon[]`, add it to `FETCHERS` in `lib/aggregate.ts`, and add its name to `SourceId` / `SOURCE_NAMES` in `lib/types.ts`.
