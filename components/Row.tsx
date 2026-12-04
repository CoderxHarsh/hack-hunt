"use client";

import { useState } from "react";
import type { Hackathon } from "@/lib/types";
import { SOURCE_NAMES } from "@/lib/types";
import { calendarUrl, compact, countdown, dateRange, teamLabel } from "@/lib/format";

const MODE_LABEL = { online: "Online", "in-person": "In person", hybrid: "Hybrid" } as const;

export default function Row({
  h,
  now,
  saved,
  applied,
  onSave,
  onApplied,
  onTheme,
}: {
  h: Hackathon;
  now: number;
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
  const visibleTags = h.tags.filter((t) => t !== "Solo allowed").slice(0, 3);

  return (
    <li className={`row ${applied ? "is-applied" : ""}`}>
      <div className={`clock ${cd.tone}`} title={h.deadline ? new Date(h.deadline).toLocaleString("en-IN") : undefined}>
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
          <span className={`src src-${h.source}`}>{SOURCE_NAMES[h.source]}</span>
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

      <div className="prize">{h.prizeText ? <strong>{h.prizeText}</strong> : <span className="none">No cash prize listed</span>}</div>

      <div className="actions">
        <a className="apply" href={h.url} target="_blank" rel="noopener noreferrer">
          {h.source === "mlh" ? "Visit site" : "Apply"}
        </a>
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
