"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import type { Hackathon } from "@/lib/types";
import { SOURCE_NAMES } from "@/lib/types";
import { countdown, dateRange, fullDateTime, prizeView, shortDate } from "@/lib/format";
import {
  ACTIVE_STAGES,
  STAGES,
  STAGE_INFO,
  countByStage,
  mergeStates,
  nextStage,
  parseState,
  setNotes,
  setStage,
  timeline,
  untrack,
  type Snapshot,
  type Stage,
  type TrackedItem,
} from "@/lib/tracker";
import { HIRING_PERKS, PERK_LABEL } from "@/lib/programs";
import { useTracker } from "./useTracker";
import { useNow } from "./useNow";

type Column = Stage | "results";
const COLUMNS: { id: Column; label: string; hint: string }[] = [
  ...ACTIVE_STAGES.map((s) => ({ id: s as Column, label: STAGE_INFO[s].label, hint: STAGE_INFO[s].hint })),
  { id: "results", label: "Results", hint: "Won, not selected or dropped" },
];
const columnOf = (s: Stage): Column => (STAGE_INFO[s].final ? "results" : s);

/** The snapshot has every field the formatters read; fill the rest so they type-check. */
const asHackathon = (s: Snapshot): Hackathon => ({ ...s, id: "", status: "open", themes: [], tags: [] });
const vtName = (key: string) => `t-${key.replace(/[^a-zA-Z0-9_-]/g, "-")}`;

/** Animate a card moving between columns with the View Transitions API when the browser has it. */
function withTransition(fn: () => void) {
  const d = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (!d.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return fn();
  d.startViewTransition(() => flushSync(fn));
}

export default function Tracker() {
  const [state, update] = useTracker();
  const now = useNow();
  const [message, setMessage] = useState("");
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<Column | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => setHydrated(true), []);

  const items = Object.values(state.items);
  const counts = countByStage(state);
  const total = items.length;

  // Open ones by nearest deadline first; closed and finished ones after, newest change first.
  const byColumn = useMemo(() => {
    const out = Object.fromEntries(COLUMNS.map((c) => [c.id, [] as TrackedItem[]])) as Record<Column, TrackedItem[]>;
    for (const it of items) out[columnOf(it.stage)].push(it);
    const rank = (it: TrackedItem) => (timeline(it, now) === "open" ? 0 : 1);
    const dl = (it: TrackedItem) => (it.snapshot.deadline ? +new Date(it.snapshot.deadline) : Infinity);
    for (const list of Object.values(out))
      list.sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? dl(a) - dl(b) : +new Date(b.updatedAt) - +new Date(a.updatedAt)));
    return out;
  }, [items, now]);

  // Arriving from a row's "open in tracker" link: bring that card into view and flash it.
  useEffect(() => {
    if (!hydrated) return;
    const key = decodeURIComponent(window.location.hash.slice(1));
    if (!key) return;
    const el = document.getElementById(vtName(key));
    if (!el) return;
    el.scrollIntoView({ block: "center" });
    el.classList.add("is-flash");
    const id = setTimeout(() => el.classList.remove("is-flash"), 1600);
    return () => clearTimeout(id);
  }, [hydrated]);

  const move = (key: string, stage: Stage) => withTransition(() => update((s) => setStage(s, key, stage)));

  function exportBackup() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `hackhunt-tracker-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setMessage(`Backup downloaded with ${total} ${total === 1 ? "event" : "events"}.`);
  }

  async function importBackup(file: File) {
    try {
      const incoming = parseState(JSON.parse(await file.text()));
      const n = Object.keys(incoming.items).length;
      if (!n) return setMessage("That file has no tracked events in it.");
      update((s) => mergeStates(s, incoming));
      setMessage(`Imported ${n} ${n === 1 ? "event" : "events"}. Where an event was in both, the newer copy was kept.`);
    } catch {
      setMessage("That file isn’t a HackHunt backup.");
    }
  }

  return (
    <main id="main" className="tracker">
      <section className="tracker__head" data-enter>
        <div>
          <h1 className="tracker__h1">
            <span className="line"><span>My applications</span></span>
          </h1>
          <p className="tracker__lead enter-up" style={{ ["--d" as string]: 0 }}>
            Every hackathon you saved, from first look to result. Drag a card to the next column, or use its stage
            menu. Notes save as you type. Everything stays in this browser, so export a backup now and then.
          </p>
        </div>
        <div className="tracker__tools enter-up" style={{ ["--d" as string]: 1 }}>
          <button type="button" className="btn btn--ghost" onClick={exportBackup} disabled={!total}>
            Export backup
          </button>
          <button type="button" className="btn btn--ghost" onClick={() => fileRef.current?.click()}>
            Import backup
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) importBackup(f);
              e.target.value = "";
            }}
          />
        </div>
        <p className="tracker__msg" role="status" aria-live="polite">
          {message}
        </p>
      </section>

      <ol className="pipeline" aria-label="Applications by stage">
        {COLUMNS.map((c) => {
          const n = c.id === "results" ? counts.won + counts.not_selected + counts.dropped : counts[c.id as Stage];
          return (
            <li key={c.id} className={`pipeline__step pipeline__step--${c.id}`}>
              <span className="pipeline__n">{hydrated ? n : 0}</span>
              <span className="pipeline__label">{c.label}</span>
              <span className="pipeline__bar" aria-hidden>
                <span style={{ transform: `scaleX(${total && hydrated ? n / total : 0})` }} />
              </span>
            </li>
          );
        })}
      </ol>

      {hydrated && total === 0 ? (
        <div className="tracker__empty">
          <h2>Nothing tracked yet</h2>
          <p>Tap the bookmark on any hackathon in the list and it lands here as Saved. Move it along as you register,
            form a team and submit.</p>
          <Link className="btn btn--primary" href="/">
            Find a hackathon
          </Link>
        </div>
      ) : (
        <div className="board">
          {COLUMNS.map((c) => (
            <section
              key={c.id}
              className={`col col--${c.id} ${overCol === c.id ? "is-over" : ""}`}
              aria-labelledby={`col-${c.id}`}
              onDragOver={(e) => {
                if (!dragKey) return;
                e.preventDefault();
                setOverCol(c.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverCol(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setOverCol(null);
                const key = dragKey;
                setDragKey(null);
                if (!key) return;
                const it = state.items[key];
                if (!it || columnOf(it.stage) === c.id) return;
                // Dropping on Results means "it's over"; the card's own menu says how (defaults to Not selected).
                move(key, c.id === "results" ? "not_selected" : (c.id as Stage));
              }}
            >
              <header className="col__head">
                <h2 id={`col-${c.id}`}>{c.label}</h2>
                <span className="col__n">{byColumn[c.id].length}</span>
              </header>
              <p className="col__hint">{c.hint}</p>
              <ul className="col__cards">
                {byColumn[c.id].map((it) => (
                  <Card
                    key={it.key}
                    it={it}
                    now={now}
                    dragging={dragKey === it.key}
                    onDragStart={() => setDragKey(it.key)}
                    onDragEnd={() => {
                      setDragKey(null);
                      setOverCol(null);
                    }}
                    onStage={(s) => move(it.key, s)}
                    onNotes={(n) => update((s) => setNotes(s, it.key, n))}
                    onRemove={() => withTransition(() => update((s) => untrack(s, it.key)))}
                  />
                ))}
                {byColumn[c.id].length === 0 && <li className="col__empty">Drop a card here</li>}
              </ul>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}

/**
 * What matters about time depends on the stage: the deadline before you submit, when results come after,
 * and nothing but the outcome once it's over.
 */
function StatusChip({ it, h, when, now }: { it: TrackedItem; h: Hackathon; when: string; now: number }) {
  const final = STAGE_INFO[it.stage].final;
  if (final) return <span className={`chip chip--stage chip--${it.stage}`}>{STAGE_INFO[it.stage].label}</span>;
  if (it.stage === "submitted") {
    const end = h.endDate && +new Date(h.endDate) > now ? h.endDate : undefined;
    return <span className="chip chip--none">{end ? `Results after ${shortDate(end, h.allDay)}` : "Waiting for results"}</span>;
  }
  if (when !== "open") return <span className="chip chip--none">{when === "over" ? "Event over" : "Registration closed"}</span>;
  // A company program saved before it opened: say when it usually does.
  if (!h.deadline && h.opensHint) return <span className="chip chip--none">{h.opensHint}</span>;
  const cd = countdown(h, now);
  // Saved: the registration deadline. Registered or team ready: the same date is now your submission deadline.
  const unit = it.stage === "saved" ? cd.unit : `left${h.deadlineApprox ? " (approx.)" : ""}`;
  return (
    <span
      className={`chip chip--${cd.tone}`}
      title={h.deadline ? `Deadline: ${fullDateTime(h.deadline)}${h.deadlineApprox ? " (approx.)" : ""}` : undefined}
    >
      {cd.big} {unit}
    </span>
  );
}

function Card({
  it,
  now,
  dragging,
  onDragStart,
  onDragEnd,
  onStage,
  onNotes,
  onRemove,
}: {
  it: TrackedItem;
  now: number;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onStage: (s: Stage) => void;
  onNotes: (n: string) => void;
  onRemove: () => void;
}) {
  const h = asHackathon(it.snapshot);
  const when = timeline(it, now);
  const dates = dateRange(h);
  const prize = prizeView(h);
  const next = nextStage(it.stage);
  const [notes, setLocal] = useState(it.notes);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [notesOpen, setNotesOpen] = useState(!!it.notes);

  // Notes: keep typing local and write to storage 400 ms after the last key.
  useEffect(() => setLocal(it.notes), [it.notes]);
  useEffect(() => {
    if (notes === it.notes) return;
    const id = setTimeout(() => {
      onNotes(notes);
      setSavedAt(Date.now());
    }, 400);
    return () => clearTimeout(id);
  }, [notes]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!confirm) return;
    const id = setTimeout(() => setConfirm(false), 4000);
    return () => clearTimeout(id);
  }, [confirm]);

  return (
    <li
      id={vtName(it.key)}
      className={`card card--${it.stage} ${dragging ? "is-dragging" : ""} ${when !== "open" ? "is-past" : ""}`}
      style={{ viewTransitionName: vtName(it.key) }}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", it.key);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
    >
      <div className="card__top">
        <span className={`src src-${h.source}`}>{SOURCE_NAMES[h.source]}</span>
        <StatusChip it={it} h={h} when={when} now={now} />
      </div>

      <h3 className="card__title">
        <a href={h.url} target="_blank" rel="noopener noreferrer">
          {h.title}
        </a>
      </h3>
      <p className="card__meta">
        {[h.mode === "online" ? "Online" : h.location || "In person", dates, prize?.main].filter(Boolean).join(" · ")}
      </p>
      {h.company && h.company.perks.length > 0 && (
        <p className="co">
          {h.company.perks.map((x) => (
            <span key={x} className={`perk perk--${HIRING_PERKS.includes(x) ? "hire" : "money"}`}>
              {PERK_LABEL[x]}
            </span>
          ))}
        </p>
      )}

      <div className="card__stage">
        <label>
          <span className="sr">Stage</span>
          <select value={it.stage} onChange={(e) => onStage(e.target.value as Stage)}>
            {STAGES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        {next && (
          <button type="button" className="btn btn--ghost btn--sm btn--next" onClick={() => onStage(next)}>
            Mark {STAGE_INFO[next].label.toLowerCase()}
            <svg className="arrow" viewBox="0 0 16 16" aria-hidden>
              <path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" />
            </svg>
          </button>
        )}
        {it.stage === "submitted" && (
          <>
            <button type="button" className="btn btn--primary btn--sm" onClick={() => onStage("won")}>
              We won
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onStage("not_selected")}>
              Not selected
            </button>
          </>
        )}
      </div>

      {notesOpen ? (
        <div className="card__notes">
          <label>
            <span className="sr">Notes for {h.title}</span>
            <textarea
              value={notes}
              onChange={(e) => setLocal(e.target.value)}
              placeholder="Team, idea, login email, links to your repo or demo…"
              rows={3}
            />
          </label>
          <span className="card__saved" aria-live="polite">
            {savedAt ? "Saved" : ""}
          </span>
        </div>
      ) : (
        <button type="button" className="link card__add-notes" onClick={() => setNotesOpen(true)}>
          Add notes
        </button>
      )}

      <div className="card__foot">
        <span className="card__history">
          {it.history
            .slice(-3)
            .map((x) => `${STAGE_INFO[x.stage].label} ${shortDate(x.at)}`)
            .join(" → ")}
        </span>
        {confirm ? (
          <span className="card__confirm">
            <button type="button" className="link link--danger" onClick={onRemove}>
              Remove for good
            </button>
            <button type="button" className="link" onClick={() => setConfirm(false)}>
              Keep
            </button>
          </span>
        ) : (
          <button type="button" className="link card__remove" onClick={() => setConfirm(true)}>
            Remove
          </button>
        )}
      </div>
    </li>
  );
}
