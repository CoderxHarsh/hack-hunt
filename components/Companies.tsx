"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { FeedResponse, Hackathon } from "@/lib/types";
import { countdown, fullDateTime, monthYear, shortDate } from "@/lib/format";
import { HIRING_PERKS, PERK_LABEL, programAsHackathon, type ProgramView } from "@/lib/programs";
import { findItem, track } from "@/lib/tracker";
import { useTracker } from "./useTracker";
import { useNow } from "./useNow";

type Region = "all" | "india" | "global";


export default function Companies({
  initialFeed = null,
  renderedAt,
}: {
  /** Rendered on the server (app/companies/page.tsx); null means the browser fetches it. */
  initialFeed?: FeedResponse | null;
  renderedAt?: number;
}) {
  const [feed, setFeed] = useState<FeedResponse | null>(initialFeed);
  const [error, setError] = useState<string | null>(null);
  const [region, setRegion] = useState<Region>("all");
  const [hiringOnly, setHiringOnly] = useState(false);
  const [tracker, updateTracker] = useTracker();
  const now = useNow(renderedAt);

  const load = useCallback(() => {
    setError(null);
    fetch("/api/hackathons")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Server returned ${r.status}`))))
      .then(setFeed)
      .catch((e) => setError(String(e.message ?? e)));
  }, []);
  useEffect(() => {
    if (!initialFeed) load();
  }, [load, initialFeed]);

  const events = useMemo(() => new Map((feed?.hackathons ?? []).map((h) => [h.id, h])), [feed]);
  const shown = useMemo(
    () =>
      (feed?.programs ?? []).filter(
        (p) => (region === "all" || p.region === region) && (!hiringOnly || p.perks.some((x) => HIRING_PERKS.includes(x))),
      ),
    [feed, region, hiringOnly],
  );
  const open = shown
    .filter((p) => p.state === "open")
    .sort((a, b) => (a.deadline ? +new Date(a.deadline) : Infinity) - (b.deadline ? +new Date(b.deadline) : Infinity));
  const upcoming = shown
    .filter((p) => p.state === "upcoming")
    .sort((a, b) => (a.nextOpens ? +new Date(a.nextOpens) : Infinity) - (b.nextOpens ? +new Date(b.nextOpens) : Infinity));

  const card = (p: ProgramView) => {
    const ev = p.eventId ? events.get(p.eventId) : undefined;
    const item: Hackathon = ev ?? programAsHackathon(p);
    return (
      <ProgramCard
        key={p.id}
        p={p}
        event={ev}
        now={now}
        tracked={findItem(tracker, item)?.key}
        onTrack={() => updateTracker((s) => track(s, item))}
      />
    );
  };

  return (
    <main id="main" className="companies">
      <section className="tracker__head" data-enter>
        <div>
          <h1 className="tracker__h1">
            <span className="line"><span>Company hackathons</span></span>
          </h1>
          <p className="tracker__lead enter-up" style={{ ["--d" as string]: 0 }}>
            Hackathons that companies and the government run on their own sites, where the big platforms don’t list
            them. Many lead straight to interviews or pre-placement offers. Most open once a year, so the ones that
            aren’t open yet show when they usually do. Save one to your tracker and come back when it opens.
          </p>
        </div>
      </section>

      <div className="companies__bar" role="group" aria-label="Filter programs">
        <div className="chips">
          {(
            [
              ["all", "Everywhere"],
              ["india", "India"],
              ["global", "Global"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} className={`chip ${region === id ? "on" : ""}`} aria-pressed={region === id} onClick={() => setRegion(id)}>
              {label}
            </button>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={hiringOnly} onChange={(e) => setHiringOnly(e.target.checked)} />
          Known to lead to an interview, PPI or internship
        </label>
      </div>

      {error && (
        <div className="empty">
          <p>Couldn’t load the programs: {error}.</p>
          <button className="btn btn--primary" onClick={load}>
            Try again
          </button>
        </div>
      )}
      {!feed && !error && (
        <div className="pgrid" aria-busy>
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="pcard skeleton" />
          ))}
        </div>
      )}

      {feed && (
        <>
          <section className="companies__group" aria-labelledby="open-h">
            <h2 id="open-h">
              Open now <span className="col__n">{open.length}</span>
            </h2>
            {open.length ? (
              <div className="pgrid">{open.map(card)}</div>
            ) : (
              <p className="companies__none">None of these is taking registrations right now.</p>
            )}
          </section>
          <section className="companies__group" aria-labelledby="soon-h">
            <h2 id="soon-h">
              Coming up <span className="col__n">{upcoming.length}</span>
            </h2>
            <div className="pgrid">{upcoming.map(card)}</div>
          </section>
          <footer className="foot">
            <p>
              Researched {feed.programsCheckedAt ? shortDate(feed.programsCheckedAt, true) : "recently"} from official
              pages and public listings. “Usually opens” comes from past editions, so the next one can move. Perks marked
              “as reported” come from third-party write-ups: check the official rules before you count on them.
            </p>
          </footer>
        </>
      )}
    </main>
  );
}

function ProgramCard({
  p,
  event,
  now,
  tracked,
  onTrack,
}: {
  p: ProgramView;
  event?: Hackathon;
  now: number;
  tracked?: string;
  onTrack: () => void;
}) {
  const cd = event?.deadline ? countdown(event, now) : undefined;
  return (
    <article className={`pcard pcard--${p.state} ${p.soon ? "pcard--soon" : ""}`}>
      <div className="pcard__top">
        <span className="pcard__org">{p.org === "government" ? "Government" : "Company"}</span>
        <span className="pcard__region">{p.region === "india" ? "India" : "Global"}</span>
        {p.state === "open" && cd ? (
          <span
            className={`pcard__state pcard__state--${cd.tone}`}
            title={event?.deadline ? `Deadline: ${fullDateTime(event.deadline)}` : undefined}
          >
            Open · {cd.big} {cd.unit}
          </span>
        ) : p.state === "open" ? (
          <span className="pcard__state">Open now</span>
        ) : (
          <span className={`pcard__state ${p.soon ? "pcard__state--soon" : ""}`}>
            {p.soon ? "Expected soon" : p.nextOpens ? `Next: ~${monthYear(p.nextOpens)}` : "Dates vary"}
          </span>
        )}
      </div>
      <h3 className="pcard__title">
        <span className="pcard__company">{p.company}</span>
        {p.program}
      </h3>
      <p className="pcard__when">
        Usually opens <strong>{p.opensLabel}</strong>
      </p>
      <p className="pcard__elig">{p.eligibility}</p>
      {p.perks.length > 0 && (
        <p className="co">
          {p.perks.map((x) => (
            <span key={x} className={`perk perk--${HIRING_PERKS.includes(x) ? "hire" : "money"}`}>
              {PERK_LABEL[x]}
            </span>
          ))}
          {p.perksSource && (
            <a className="co__src" href={p.perksSource} target="_blank" rel="noopener noreferrer" title={p.perksNote}>
              {p.perksNote?.startsWith("Reported") ? "as reported" : "source"}
            </a>
          )}
        </p>
      )}
      <p className="pcard__last">
        {p.lastEdition}{" "}
        <a href={p.source} target="_blank" rel="noopener noreferrer">
          (source)
        </a>
      </p>
      <div className="pcard__actions">
        {event ? (
          <a className="btn btn--primary btn--sm" href={event.url} target="_blank" rel="noopener noreferrer">
            Apply
          </a>
        ) : (
          <a className="btn btn--ghost btn--sm" href={p.url} target="_blank" rel="noopener noreferrer">
            Official page
          </a>
        )}
        {tracked ? (
          <Link className="btn btn--ghost btn--sm btn--next" href={`/tracker#${encodeURIComponent(tracked)}`}>
            In your tracker
          </Link>
        ) : (
          <button type="button" className="btn btn--ghost btn--sm" onClick={onTrack}>
            {event ? "Save to tracker" : "Track it"}
          </button>
        )}
      </div>
    </article>
  );
}
