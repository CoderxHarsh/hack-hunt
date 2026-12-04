"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import type { FeedResponse, Mode, SourceId, Status } from "@/lib/types";
import { SOURCE_NAMES, hasMark, idsOf, sourcesOf } from "@/lib/types";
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
import Row from "./Row";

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

function useStoredSet(key: string) {
  const [set, setSet] = useState<Set<string>>(new Set());
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setSet(new Set(JSON.parse(raw)));
    } catch {}
  }, [key]);
  /** ids = every id of one event (main + alternates). Marked under any of them → unmark all; else mark the main id. */
  const toggle = useCallback(
    (ids: string[]) =>
      setSet((prev) => {
        const next = new Set(prev);
        if (ids.some((id) => next.has(id))) ids.forEach((id) => next.delete(id));
        else next.add(ids[0]);
        try {
          localStorage.setItem(key, JSON.stringify([...next]));
        } catch {}
        return next;
      }),
    [key],
  );
  return [set, toggle] as const;
}

/** Current time, refreshed every minute and when the tab comes back, so countdowns tick and closed events drop out. */
function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = setInterval(tick, intervalMs);
    const onVisible = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs]);
  return now;
}

function toggleIn<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

export default function Explorer() {
  const [feed, setFeed] = useState<FeedResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState<Filters>(DEFAULT_FILTERS);
  const [ready, setReady] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [panelOpen, setPanelOpen] = useState(false);
  const [saved, toggleSaved] = useStoredSet("hh:saved");
  const [applied, toggleApplied] = useStoredSet("hh:applied");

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
    load();
  }, [load]);

  useEffect(() => {
    if (!ready) return;
    const qs = filtersToQuery(f);
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
    setShown(PAGE);
  }, [f, ready]);

  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((prev) => ({ ...prev, [k]: v }));

  const now = useNow();
  // The feed can be up to ~2h old (CDN cache), so drop anything that closed since it was built.
  const all = useMemo(() => (feed?.hackathons ?? []).filter((h) => !isClosed(h, now)), [feed, now]);
  const res = useMemo(() => applyFilters(all, f, { saved, applied }, now), [all, f, saved, applied, now]);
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
  const savedCount = all.filter((h) => hasMark(saved, h)).length;
  const appliedCount = all.filter((h) => hasMark(applied, h)).length;
  const activeCount =
    f.modes.length + f.statuses.length + f.sources.length + (f.country ? 1 : 0) + (f.theme ? 1 : 0) +
    (f.within ? 1 : 0) + (f.cashOnly ? 1 : 0) + (f.soloOnly ? 1 : 0) + (f.beginner ? 1 : 0) + (f.hidePaid ? 1 : 0);
  const failed = feed?.sources.filter((s) => !s.ok) ?? [];
  const partial = feed?.sources.filter((s) => s.ok && s.warnings?.length) ?? [];

  return (
    <div className="shell">
      <header className="top">
        <a className="brand" href="/" aria-label="HackHunt home">
          <span className="mark" aria-hidden>H</span>HackHunt
        </a>
        <h1 className="headline">
          {feed ? (
            <>
              <span className="count">{all.length}</span> hackathons you can still get into.
            </>
          ) : (
            "Finding every hackathon you can still get into…"
          )}
        </h1>
        <p className="sub">
          Pulled from Devpost, MLH, Devfolio, Unstop and HackerEarth every hour, sorted by the deadline that
          matters. {feed ? `${openCount} are taking registrations right now.` : ""}
        </p>
        <label className="search">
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
        </label>
      </header>

      <div className="body">
        <aside className={`panel ${panelOpen ? "open" : ""}`} aria-label="Filters">
          <div className="panel-head">
            <h2>Filters</h2>
            {activeCount > 0 && (
              <button
                className="link"
                onClick={() => setF({ ...DEFAULT_FILTERS, q: f.q, sort: f.sort, tab: f.tab })}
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
            <select value={f.country} onChange={(e) => set("country", e.target.value)} aria-label="Country">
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
            <legend>Theme</legend>
            <select value={f.theme} onChange={(e) => set("theme", e.target.value)} aria-label="Theme">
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
            <div className="tabs" role="tablist">
              {(
                [
                  ["all", "All"],
                  ["saved", `Saved ${savedCount || ""}`],
                  ["applied", `Applied ${appliedCount || ""}`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={f.tab === id}
                  className={f.tab === id ? "on" : ""}
                  onClick={() => set("tab", id)}
                >
                  {label.trim()}
                </button>
              ))}
            </div>
            <button className="filters-btn" onClick={() => setPanelOpen(true)}>
              Filters{activeCount ? ` (${activeCount})` : ""}
            </button>
            <select
              className="sort"
              value={f.sort}
              onChange={(e) => set("sort", e.target.value as SortKey)}
              aria-label="Sort by"
            >
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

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
              {f.tab === "saved" ? (
                <p>Nothing saved yet. Tap the bookmark on any hackathon to keep it here.</p>
              ) : f.tab === "applied" ? (
                <p>Mark hackathons as applied after you register, and they’ll collect here.</p>
              ) : (
                <p>No hackathons match these filters. Remove one or two to see more.</p>
              )}
              {activeCount > 0 && (
                <button className="link" onClick={() => setF({ ...DEFAULT_FILTERS, tab: f.tab })}>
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
                  saved={hasMark(saved, h)}
                  applied={hasMark(applied, h)}
                  onSave={() => toggleSaved(idsOf(h))}
                  onApplied={() => toggleApplied(idsOf(h))}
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
                Saved and applied marks stay in this browser only. Always check eligibility on the event page before
                you register.
              </p>
            </footer>
          )}
        </main>
      </div>
      {panelOpen && <div className="scrim" onClick={() => setPanelOpen(false)} />}
    </div>
  );
}
