"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import type { FeedResponse, Mode, SourceId, Status } from "@/lib/types";
import { SOURCE_NAMES, sourcesOf } from "@/lib/types";
import { isClosed } from "@/lib/status";
import { fullDateTime, listJoin } from "@/lib/format";
import {
  DEFAULT_FILTERS,
  applyFilters,
  countryOf,
  filtersFromQuery,
  filtersToQuery,
  type Filters,
  type SortKey,
  type Unknown,
} from "@/lib/filters";
import { findItem, migrateLegacy, refreshFromFeed, track, untrack } from "@/lib/tracker";
import Row from "./Row";
import { clearLegacy, readLegacy, useTracker } from "./useTracker";
import { useNow } from "./useNow";
import CountUp from "./CountUp";
import { globePoints } from "./globe/points";

// three.js is ~150 kB gzipped: load it after the list, and never on the server.
const Globe = dynamic(() => import("./globe/Globe"), { ssr: false, loading: () => <div className="globe" /> });

const PAGE = 40;
const MODES: { id: Mode; label: string }[] = [
  { id: "online", label: "Online" },
  { id: "in-person", label: "In person" },
  { id: "hybrid", label: "Hybrid" },
];
const STATUSES: { id: Status; label: string }[] = [
  { id: "open", label: "Registrations open" },
  { id: "upcoming", label: "Opens soon" },
];
const SORTS: { id: SortKey; label: string }[] = [
  { id: "deadline", label: "Deadline, soonest first" },
  { id: "start", label: "Start date" },
  { id: "prize", label: "Biggest prize" },
  { id: "popular", label: "Most registrations" },
];
const WITHIN = [
  { v: 0, label: "Any time" },
  { v: 3, label: "Next 3 days" },
  { v: 7, label: "Next 7 days" },
  { v: 30, label: "Next 30 days" },
];

function toggleIn<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

export default function Explorer({
  initialFeed = null,
  renderedAt,
}: {
  /** The feed rendered on the server (app/page.tsx). Null when the server couldn't get one: the client fetches it. */
  initialFeed?: FeedResponse | null;
  /** When the server rendered the page; the first client render uses it so the HTML matches. */
  renderedAt?: number;
}) {
  const [feed, setFeed] = useState<FeedResponse | null>(initialFeed);
  const fromServer = initialFeed !== null;
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState<Filters>(DEFAULT_FILTERS);
  const [ready, setReady] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [panelOpen, setPanelOpen] = useState(false);
  const [tracker, updateTracker] = useTracker();

  const load = useCallback(() => {
    setError(null);
    fetch("/api/hackathons")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Server returned ${r.status}`))))
      .then(setFeed)
      .catch((e) => setError(String(e.message ?? e)));
  }, []);

  useEffect(() => {
    setF(filtersFromQuery(window.location.search));
    setReady(true);
    if (!fromServer) load();
  }, [load, fromServer]);

  useEffect(() => {
    if (!ready) return;
    const qs = filtersToQuery(f);
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
    setShown(PAGE);
  }, [f, ready]);

  // Keep tracked events' details fresh, and move marks from the old Saved/Applied lists into the tracker once.
  useEffect(() => {
    if (!feed) return;
    const legacy = readLegacy();
    updateTracker((s) => refreshFromFeed(legacy ? migrateLegacy(s, legacy, feed.hackathons) : s, feed.hackathons));
    if (legacy) clearLegacy();
  }, [feed, updateTracker]);

  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((prev) => ({ ...prev, [k]: v }));

  const now = useNow(renderedAt);
  // The feed can be up to ~2h old (CDN cache), so drop anything that closed since it was built.
  const all = useMemo(() => (feed?.hackathons ?? []).filter((h) => !isClosed(h, now)), [feed, now]);
  const res = useMemo(() => applyFilters(all, f, now), [all, f, now]);
  // Confirmed matches first, then the ones the platform is silent about (with a note on each row).
  const results = useMemo(
    () => [...res.sure.map((h) => ({ h, unknown: [] as Unknown[] })), ...res.unsure],
    [res],
  );

  const countries = useMemo(() => {
    const m = new Map<string, number>();
    for (const h of all) {
      const c = countryOf(h);
      if (c) m.set(c, (m.get(c) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [all]);

  const themes = useMemo(() => {
    const m = new Map<string, number>();
    for (const h of all) for (const t of h.themes) m.set(t, (m.get(t) ?? 0) + 1);
    return [...m.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 40);
  }, [all]);

  const openCount = all.filter((h) => h.status === "open").length;
  const programsOpen = feed?.programs?.filter((p) => p.state === "open").length ?? 0;
  const inIndia = all.filter((h) => h.country === "India").length;
  const closingSoon = all.filter((h) => h.deadline && +new Date(h.deadline) - now < 3 * 86400000).length;
  const globe = useMemo(() => globePoints(all, now), [all, now]);
  const activeCount =
    f.modes.length + f.statuses.length + f.sources.length + (f.country ? 1 : 0) + (f.theme ? 1 : 0) +
    (f.within ? 1 : 0) + (f.cashOnly ? 1 : 0) + (f.soloOnly ? 1 : 0) + (f.beginner ? 1 : 0) + (f.hidePaid ? 1 : 0) +
    (f.companyOnly ? 1 : 0) + (f.hiring ? 1 : 0);
  const failed = feed?.sources.filter((s) => !s.ok) ?? [];
  const partial = feed?.sources.filter((s) => s.ok && s.warnings?.length) ?? [];

  return (
    <>
      <section className="hero" aria-labelledby="hero-h" data-enter>
        <div className="hero__in">
          <div className="hero__copy">
            <h1 id="hero-h" className="hero__h1">
              <span className="line"><span>Every hackathon</span></span>
              <span className="line"><span>you can still</span></span>
              <span className="line"><span>get into.</span></span>
            </h1>
            <p className="hero__lead enter-up" style={{ ["--d" as string]: 0 }}>
              One list from Devpost, MLH, Devfolio, Unstop, HackerEarth and Hack2skill, refreshed every hour. Closed events drop
              out, the nearest deadline comes first, and prizes are shown in rupees.
            </p>
            <label className="search enter-up" style={{ ["--d" as string]: 1 }}>
              <span className="sr">Search hackathons</span>
              <svg viewBox="0 0 24 24" aria-hidden>
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                type="search"
                placeholder="Search by name, theme, city or organiser"
                value={f.q}
                onChange={(e) => set("q", e.target.value)}
              />
              <a className="search__go" href="#main">
                See the list
              </a>
            </label>
            <dl className="stats enter-up" style={{ ["--d" as string]: 2 }}>
              <div>
                <dt>open now</dt>
                <dd>{feed ? <CountUp to={all.length} animate={!fromServer} /> : "—"}</dd>
              </div>
              <div>
                <dt>in India</dt>
                <dd>{feed ? <CountUp to={inIndia} animate={!fromServer} /> : "—"}</dd>
              </div>
              <div className="stats__hot">
                <dt>close in 3 days</dt>
                <dd>{feed ? <CountUp to={closingSoon} animate={!fromServer} /> : "—"}</dd>
              </div>
              <div>
                <dt>taking registrations</dt>
                <dd>{feed ? <CountUp to={openCount} animate={!fromServer} /> : "—"}</dd>
              </div>
            </dl>
          </div>
          <div className="hero__visual" aria-hidden>
            <Globe points={globe.points} online={globe.online} />
            <ul className="legend">
              <li className="legend__lime">in person</li>
              <li className="legend__hot">closes in 3 days</li>
              <li className="legend__ring">online, in orbit</li>
            </ul>
          </div>
        </div>
      </section>

      <div className="shell" id="main">

      <div className="body">
        <aside className={`panel ${panelOpen ? "open" : ""}`} aria-label="Filters">
          <div className="panel-head">
            <h2>Filters</h2>
            {activeCount > 0 && (
              <button
                className="link"
                onClick={() => setF({ ...DEFAULT_FILTERS, q: f.q, sort: f.sort })}
              >
                Clear {activeCount}
              </button>
            )}
            <button className="link close" onClick={() => setPanelOpen(false)}>
              Done
            </button>
          </div>

          <fieldset>
            <legend>Where</legend>
            <div className="chips">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  className={`chip ${f.modes.includes(m.id) ? "on" : ""}`}
                  aria-pressed={f.modes.includes(m.id)}
                  onClick={() => set("modes", toggleIn(f.modes, m.id))}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <label className="field-label" htmlFor="f-country">
              Country
            </label>
            <select id="f-country" value={f.country} onChange={(e) => set("country", e.target.value)}>
              <option value="">Any country</option>
              {countries.map(([c, n]) => (
                <option key={c} value={c}>
                  {c} ({n})
                </option>
              ))}
            </select>
          </fieldset>

          <fieldset>
            <legend>Status</legend>
            <div className="chips">
              {STATUSES.map((s) => (
                <button
                  key={s.id}
                  className={`chip ${f.statuses.includes(s.id) ? "on" : ""}`}
                  aria-pressed={f.statuses.includes(s.id)}
                  onClick={() => set("statuses", toggleIn(f.statuses, s.id))}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>Deadline</legend>
            <div className="chips">
              {WITHIN.map((w) => (
                <button
                  key={w.v}
                  className={`chip ${f.within === w.v ? "on" : ""}`}
                  aria-pressed={f.within === w.v}
                  onClick={() => set("within", w.v)}
                >
                  {w.label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="sr">Theme</legend>
            <label className="field-label field-label--legend" htmlFor="f-theme">
              Theme
            </label>
            <select id="f-theme" value={f.theme} onChange={(e) => set("theme", e.target.value)}>
              <option value="">Any theme</option>
              {themes.map(([t, n]) => (
                <option key={t} value={t}>
                  {t} ({n})
                </option>
              ))}
            </select>
          </fieldset>

          <fieldset>
            <legend>Must have</legend>
            {(
              [
                ["cashOnly", "Cash prize"],
                ["soloOnly", "Solo participation allowed"],
                ["beginner", "Beginner friendly"],
                ["hidePaid", "Free to enter"],
                ["companyOnly", "Run by a company"],
                ["hiring", "Known to lead to an interview, PPI or internship"],
                ["hideInvite", "Hide invite-only events"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="check">
                <input type="checkbox" checked={f[k]} onChange={(e) => set(k, e.target.checked)} />
                {label}
              </label>
            ))}
          </fieldset>

          <fieldset>
            <legend>Platform</legend>
            <div className="chips">
              {(Object.keys(SOURCE_NAMES) as SourceId[]).map((s) => {
                const n = all.filter((h) => sourcesOf(h).includes(s)).length;
                return (
                  <button
                    key={s}
                    className={`chip ${f.sources.includes(s) ? "on" : ""}`}
                    aria-pressed={f.sources.includes(s)}
                    onClick={() => set("sources", toggleIn(f.sources, s))}
                  >
                    {SOURCE_NAMES[s]} <span className="n">{n}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        </aside>

        <main className="list">
          <div className="toolbar">
            <button className="filters-btn" onClick={() => setPanelOpen(true)}>
              Filters{activeCount ? ` (${activeCount})` : ""}
            </button>
            <label className="sort-label" htmlFor="f-sort">
              Sort by
            </label>
            <select id="f-sort" className="sort" value={f.sort} onChange={(e) => set("sort", e.target.value as SortKey)}>
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          {feed?.programs && (
            <Link className="programs-strip" href="/companies">
              <span className="programs-strip__label">Company hackathons</span>
              <span>
                <strong>{programsOpen}</strong> open now on company sites, <strong>{feed.programs.length - programsOpen}</strong>{" "}
                coming up, from Google, Microsoft, JPMorgan, Flipkart and more
              </span>
              <svg className="arrow" viewBox="0 0 16 16" aria-hidden>
                <path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" />
              </svg>
            </Link>
          )}

          {feed && (
            <p className="result-count" aria-live="polite">
              {results.length === all.length && res.unsure.length === 0
                ? `Showing all ${all.length}`
                : res.unsure.length === 0
                  ? `${res.sure.length} of ${all.length} match`
                  : `${res.sure.length} of ${all.length} match, and ${res.unsure.length} more might (the platform doesn’t say)`}
            </p>
          )}

          {error && (
            <div className="empty">
              <p>Couldn’t load the list: {error}.</p>
              <button className="apply" onClick={load}>
                Try again
              </button>
            </div>
          )}

          {!feed && !error && (
            <ol className="rows" aria-busy>
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="row skeleton" />
              ))}
            </ol>
          )}

          {feed && results.length === 0 && (
            <div className="empty">
              <p>No hackathons match these filters. Remove one or two to see more.</p>
              {activeCount > 0 && (
                <button className="link" onClick={() => setF(DEFAULT_FILTERS)}>
                  Clear all filters
                </button>
              )}
            </div>
          )}

          <ol className="rows">
            {results.slice(0, shown).map(({ h, unknown }, i) => (
              <Fragment key={h.id}>
                {i === res.sure.length && (
                  <li className="unsure-head">
                    <strong>Might also match.</strong> These platforms don’t say whether the event has everything you
                    picked, so check the event page before you apply.
                  </li>
                )}
                <Row
                  h={h}
                  now={now}
                  unknown={unknown}
                  tracked={findItem(tracker, h)}
                  onTrack={(stage) => updateTracker((s) => track(s, h, stage))}
                  onUntrack={(key) => updateTracker((s) => untrack(s, key))}
                  onTheme={(t) => set("theme", t)}
                />
              </Fragment>
            ))}
          </ol>

          {results.length > shown && (
            <button className="more" onClick={() => setShown((n) => n + PAGE)}>
              Show {Math.min(PAGE, results.length - shown)} more
            </button>
          )}

          {feed && (
            <footer className="foot">
              <p>
                Updated {fullDateTime(feed.updatedAt)}.
                {failed.length > 0 &&
                  ` ${listJoin(failed.map((s) => s.name))} didn’t respond this time, so ${
                    failed.length > 1 ? "their" : "its"
                  } events are missing.`}
                {partial.length > 0 &&
                  ` Some ${listJoin(partial.map((s) => s.name))} events may be missing (${partial
                    .map((s) => `${s.name}: ${s.warnings!.join(", ")}`)
                    .join("; ")}).`}
                {(failed.length > 0 || partial.length > 0) && " We’ll try again within 10 minutes."}
              </p>
              <p>
                Your tracker is stored in this browser only (export a backup from the tracker page). Always check eligibility on the event page before
                you register.
              </p>
            </footer>
          )}
        </main>
      </div>
      {panelOpen && <div className="scrim" onClick={() => setPanelOpen(false)} />}
      </div>
    </>
  );
}
