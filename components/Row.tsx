"use client";

import { Fragment, useState } from "react";
import type { Hackathon, SourceId } from "@/lib/types";
import { SOURCE_NAMES, sourcesOf } from "@/lib/types";
import { calendarUrl, compact, countdown, dateRange, fullDateTime, prizeView, teamLabel } from "@/lib/format";
import type { Unknown } from "@/lib/filters";

const MODE_LABEL = { online: "Online", "in-person": "In person", hybrid: "Hybrid" } as const;

/** MLH links go to the event's own site, not an MLH form. With several platforms, name the one this button opens. */
function applyLabel(source: SourceId, several: boolean): string {
  if (source === "mlh") return "Visit site";
  return several ? `Apply on ${SOURCE_NAMES[source]}` : "Apply";
}

const UNKNOWN_TEXT: Record<Unknown, string> = {
  country: "which country it’s in",
  deadline: "the deadline",
  "cash prize": "whether there’s a cash prize",
  "solo entry": "whether you can enter solo",
  "beginner-friendly": "whether it’s beginner-friendly",
  "entry fee": "whether there’s an entry fee",
};

export default function Row({
  h,
  now,
  unknown = [],
  saved,
  applied,
  onSave,
  onApplied,
  onTheme,
}: {
  h: Hackathon;
  now: number;
  /** Active filters this event's platform says nothing about. */
  unknown?: Unknown[];
  saved: boolean;
  applied: boolean;
  onSave: () => void;
  onApplied: () => void;
  onTheme: (t: string) => void;
}) {
  const [imgOk, setImgOk] = useState(true);
  const cd = countdown(h, now);
  const dates = dateRange(h);
  const team = teamLabel(h);
  const cal = calendarUrl(h);
  const visibleTags = [
    ...(h.beginnerFriendly ? ["Beginner friendly"] : []),
    ...(h.freeEntry === false ? ["Paid entry"] : []),
    ...h.tags,
  ].slice(0, 3);
  const alts = h.alternates ?? [];
  const prize = prizeView(h);

  return (
    <li className={`row ${applied ? "is-applied" : ""}`}>
      <div
        className={`clock ${cd.tone}`}
        title={
          h.deadlineApprox
            ? "The platform doesn’t publish the exact deadline time. Check the event page."
            : h.deadline
              ? `Deadline: ${fullDateTime(h.deadline)}`
              : undefined
        }
      >
        <span className={`big ${cd.big.includes(" ") ? "date" : ""}`}>{cd.big}</span>
        <span className="unit">{cd.unit}</span>
      </div>

      <div className="thumb" aria-hidden>
        {h.image && imgOk ? (
          <img src={h.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setImgOk(false)} />
        ) : (
          <span>{h.title[0]}</span>
        )}
      </div>

      <div className="info">
        <h3>
          <a href={h.url} target="_blank" rel="noopener noreferrer">
            {h.title}
          </a>
        </h3>
        <p className="by">
          {h.organizer ?? h.tagline ?? ""}
          {sourcesOf(h).map((s) => (
            <span key={s} className={`src src-${s}`}>
              {SOURCE_NAMES[s]}
            </span>
          ))}
        </p>
        <ul className="facts">
          <li className={`mode mode-${h.mode}`}>
            {MODE_LABEL[h.mode]}
            {h.mode !== "online" && h.location ? `, ${h.location}` : ""}
          </li>
          {dates && <li>{dates}</li>}
          {team && <li>{team}</li>}
          {h.participants ? <li>{compact(h.participants)} registered</li> : null}
          {visibleTags.map((t) => (
            <li key={t} className="tag">
              {t}
            </li>
          ))}
        </ul>
        {unknown.length > 0 && (
          <p className="unsure-note">
            {SOURCE_NAMES[h.source]} doesn’t say {unknown.map((u) => UNKNOWN_TEXT[u]).join(" or ")}. Check the event
            page.
          </p>
        )}
        {h.themes.length > 0 && (
          <div className="themes">
            {h.themes.slice(0, 4).map((t) => (
              <button key={t} onClick={() => onTheme(t)} title={`Show only ${t}`}>
                {t}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="prize">
        {prize ? (
          <>
            <strong>{prize.main}</strong>
            {prize.original && <span className="orig">{prize.original}</span>}
          </>
        ) : (
          <span className="none">{h.hasCashPrize === false ? "No cash prize" : "Prize not listed"}</span>
        )}
      </div>

      <div className="actions">
        <a className="apply" href={h.url} target="_blank" rel="noopener noreferrer">
          {applyLabel(h.source, alts.length > 0)}
        </a>
        {alts.length > 0 && (
          <p className="also">
            or apply on{" "}
            {alts.map((a, i) => (
              <Fragment key={a.id}>
                {i > 0 && ", "}
                <a href={a.url} target="_blank" rel="noopener noreferrer">
                  {a.source === "mlh" ? "event site" : SOURCE_NAMES[a.source]}
                </a>
              </Fragment>
            ))}
          </p>
        )}
        <div className="mini">
          <button onClick={onSave} aria-pressed={saved} title={saved ? "Remove from saved" : "Save for later"}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M6 3h12v18l-6-4-6 4z" fill={saved ? "currentColor" : "none"} />
            </svg>
            <span className="sr">{saved ? "Saved" : "Save"}</span>
          </button>
          <button onClick={onApplied} aria-pressed={applied} title={applied ? "Unmark as applied" : "Mark as applied"}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <circle cx="12" cy="12" r="9" fill={applied ? "currentColor" : "none"} />
              <path d="m8 12.5 3 3 5-6" stroke={applied ? "white" : "currentColor"} />
            </svg>
            <span className="sr">{applied ? "Applied" : "Mark applied"}</span>
          </button>
          {cal && (
            <a href={cal} target="_blank" rel="noopener noreferrer" title="Add deadline to Google Calendar">
              <svg viewBox="0 0 24 24" aria-hidden>
                <rect x="4" y="5" width="16" height="15" rx="2" />
                <path d="M4 10h16M9 3v4M15 3v4" />
              </svg>
              <span className="sr">Add deadline to calendar</span>
            </a>
          )}
        </div>
      </div>
    </li>
  );
}
