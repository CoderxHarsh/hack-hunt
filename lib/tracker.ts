/**
 * Application tracker: pure state functions (no React, no localStorage) so they can be unit-tested.
 * Storage and the React hook live in components/useTracker.ts.
 *
 * Each tracked event keeps a snapshot of the hackathon, so it stays in the tracker after the event closes
 * and drops out of the live feed.
 */
import type { Alternate, Hackathon, Mode, SourceId } from "./types";
import { idsOf } from "./types";
import type { CompanyTag } from "./programs";

export type Stage = "saved" | "registered" | "team" | "submitted" | "won" | "not_selected" | "dropped";

export interface StageInfo {
  id: Stage;
  label: string;
  hint: string;
  /** Won / not selected / dropped: the journey is over. */
  final?: boolean;
}

export const STAGES: StageInfo[] = [
  { id: "saved", label: "Saved", hint: "Interested, not signed up yet" },
  { id: "registered", label: "Registered", hint: "Signed up on the platform" },
  { id: "team", label: "Team ready", hint: "Team formed and idea picked" },
  { id: "submitted", label: "Submitted", hint: "Project handed in" },
  { id: "won", label: "Won", hint: "Prize or shortlist", final: true },
  { id: "not_selected", label: "Not selected", hint: "Didn’t make it this time", final: true },
  { id: "dropped", label: "Dropped", hint: "Decided not to go ahead", final: true },
];

export const STAGE_INFO = Object.fromEntries(STAGES.map((s) => [s.id, s])) as Record<Stage, StageInfo>;
const STAGE_IDS = new Set<string>(STAGES.map((s) => s.id));
/** The four "in progress" stages, in order. Final stages are shown together as Results. */
export const ACTIVE_STAGES: Stage[] = ["saved", "registered", "team", "submitted"];

export function nextStage(s: Stage): Stage | undefined {
  const i = ACTIVE_STAGES.indexOf(s);
  return i >= 0 && i < ACTIVE_STAGES.length - 1 ? ACTIVE_STAGES[i + 1] : undefined;
}

/** What we keep about an event so the tracker works without the live feed. */
export interface Snapshot {
  title: string;
  url: string;
  source: SourceId;
  alternates?: Alternate[];
  organizer?: string;
  image?: string;
  mode: Mode;
  location?: string;
  deadline?: string;
  deadlineApprox?: boolean;
  startDate?: string;
  endDate?: string;
  allDay?: boolean;
  prizeText?: string;
  prizeUSD?: number;
  prizeCurrency?: string;
  company?: CompanyTag;
  opensHint?: string;
}

export interface TrackedItem {
  /** Stable key: the event's main id when it was first tracked. */
  key: string;
  /** Every id this event has been seen under (main listing can switch platforms between refreshes). */
  ids: string[];
  snapshot: Snapshot;
  stage: Stage;
  notes: string;
  history: { stage: Stage; at: string }[];
  addedAt: string;
  updatedAt: string;
}

export interface TrackerState {
  version: 1;
  items: Record<string, TrackedItem>;
}

export const EMPTY: TrackerState = { version: 1, items: {} };

export function snapshotOf(h: Hackathon): Snapshot {
  const { title, url, source, alternates, organizer, image, mode, location, deadline, deadlineApprox, startDate,
    endDate, allDay, prizeText, prizeUSD, prizeCurrency, company, opensHint } = h;
  // JSON round-trip drops undefined keys, so a stored snapshot compares equal to a fresh one.
  return JSON.parse(JSON.stringify({ title, url, source, alternates, organizer, image, mode, location, deadline,
    deadlineApprox, startDate, endDate, allDay, prizeText, prizeUSD, prizeCurrency, company, opensHint }));
}

/** The tracked item for this event, matched on any of its ids. */
export function findItem(state: TrackerState, h: Hackathon): TrackedItem | undefined {
  const ids = idsOf(h);
  return Object.values(state.items).find((it) => it.ids.some((id) => ids.includes(id)));
}

export function track(state: TrackerState, h: Hackathon, stage: Stage = "saved", now = new Date()): TrackerState {
  const existing = findItem(state, h);
  if (existing) return setStage(state, existing.key, stage, now);
  const at = now.toISOString();
  const item: TrackedItem = {
    key: h.id,
    ids: idsOf(h),
    snapshot: snapshotOf(h),
    stage,
    notes: "",
    history: [{ stage, at }],
    addedAt: at,
    updatedAt: at,
  };
  return { ...state, items: { ...state.items, [item.key]: item } };
}

export function setStage(state: TrackerState, key: string, stage: Stage, now = new Date()): TrackerState {
  const it = state.items[key];
  if (!it || it.stage === stage) return state;
  const at = now.toISOString();
  return {
    ...state,
    items: { ...state.items, [key]: { ...it, stage, history: [...it.history, { stage, at }], updatedAt: at } },
  };
}

export function setNotes(state: TrackerState, key: string, notes: string, now = new Date()): TrackerState {
  const it = state.items[key];
  if (!it || it.notes === notes) return state;
  return { ...state, items: { ...state.items, [key]: { ...it, notes, updatedAt: now.toISOString() } } };
}

export function untrack(state: TrackerState, key: string): TrackerState {
  if (!state.items[key]) return state;
  const items = { ...state.items };
  delete items[key];
  return { ...state, items };
}

/**
 * Refresh snapshots from the live feed (deadlines move, new platforms appear). Returns the same object when
 * nothing changed, so callers can skip a write.
 */
export function refreshFromFeed(state: TrackerState, feed: Hackathon[]): TrackerState {
  let changed = false;
  const items = { ...state.items };
  for (const it of Object.values(state.items)) {
    const h = feed.find((x) => idsOf(x).some((id) => it.ids.includes(id)));
    if (!h) continue;
    const snapshot = snapshotOf(h);
    const ids = [...new Set([...it.ids, ...idsOf(h)])];
    if (JSON.stringify(snapshot) !== JSON.stringify(it.snapshot) || ids.length !== it.ids.length) {
      items[it.key] = { ...it, snapshot, ids };
      changed = true;
    }
  }
  return changed ? { ...state, items } : state;
}

/**
 * One-time move from the old "hh:saved" / "hh:applied" id lists. Only ids still in the feed can be moved
 * (the old lists kept no event details). Applied → Registered.
 */
export function migrateLegacy(
  state: TrackerState,
  legacy: { saved: string[]; applied: string[] },
  feed: Hackathon[],
  now = new Date(),
): TrackerState {
  let next = state;
  for (const h of feed) {
    const ids = idsOf(h);
    if (findItem(next, h)) continue;
    if (ids.some((id) => legacy.applied.includes(id))) next = track(next, h, "registered", now);
    else if (ids.some((id) => legacy.saved.includes(id))) next = track(next, h, "saved", now);
  }
  return next;
}

/** Parse stored or imported JSON. Anything malformed is dropped item by item rather than wiping everything. */
export function parseState(raw: unknown): TrackerState {
  const items: Record<string, TrackedItem> = {};
  const src = (raw as any)?.items;
  if (src && typeof src === "object") {
    for (const [key, v] of Object.entries<any>(src)) {
      if (!v || typeof v !== "object" || !STAGE_IDS.has(v.stage)) continue;
      const s = v.snapshot;
      if (!s || typeof s.title !== "string" || typeof s.url !== "string" || !/^https?:\/\//.test(s.url)) continue;
      items[key] = {
        key,
        ids: Array.isArray(v.ids) && v.ids.length ? v.ids.map(String) : [key],
        snapshot: s,
        stage: v.stage,
        notes: typeof v.notes === "string" ? v.notes : "",
        history: Array.isArray(v.history) ? v.history.filter((x: any) => STAGE_IDS.has(x?.stage)) : [],
        addedAt: String(v.addedAt ?? new Date(0).toISOString()),
        updatedAt: String(v.updatedAt ?? v.addedAt ?? new Date(0).toISOString()),
      };
    }
  }
  return { version: 1, items };
}

/** Import a backup: for an event in both, the copy changed most recently wins. */
export function mergeStates(current: TrackerState, incoming: TrackerState): TrackerState {
  const items = { ...current.items };
  for (const it of Object.values(incoming.items)) {
    const mine = items[it.key];
    if (!mine || +new Date(it.updatedAt) > +new Date(mine.updatedAt)) items[it.key] = it;
  }
  return { version: 1, items };
}

/** Where an item stands in time, for sorting and the card label. */
export function timeline(it: TrackedItem, now = Date.now()): "open" | "closed" | "over" {
  const end = it.snapshot.endDate ? +new Date(it.snapshot.endDate) : undefined;
  if (end !== undefined && end < now) return "over";
  const dl = it.snapshot.deadline ? +new Date(it.snapshot.deadline) : undefined;
  if (dl !== undefined && dl <= now) return "closed";
  return "open";
}

export function countByStage(state: TrackerState): Record<Stage, number> {
  const out = Object.fromEntries(STAGES.map((s) => [s.id, 0])) as Record<Stage, number>;
  for (const it of Object.values(state.items)) out[it.stage]++;
  return out;
}
