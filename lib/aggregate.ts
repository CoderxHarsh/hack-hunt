import type { FeedResponse, Hackathon, SourceId, SourceReport, SourceResult } from "./types";
import { SOURCE_NAMES, isDegraded, sourcesOf } from "./types";
import { titleKey } from "./util";
import { isClosed } from "./status";
import { inferCountry, normalizeCountry } from "./geo";
import { attachPrograms, programEvents, programViews } from "./programs";
import { PROGRAMS_CHECKED_AT, loadPrograms } from "./programs-data";
import { fetchDevpost } from "./sources/devpost";
import { fetchDevfolio } from "./sources/devfolio";
import { fetchUnstop } from "./sources/unstop";
import { fetchMlh } from "./sources/mlh";
import { fetchHackerEarth } from "./sources/hackerearth";
import { fetchHack2skill } from "./sources/hack2skill";

const FETCHERS: Record<Exclude<SourceId, "company">, () => Promise<SourceResult>> = {
  devpost: fetchDevpost,
  mlh: fetchMlh,
  devfolio: fetchDevfolio,
  unstop: fetchUnstop,
  hackerearth: fetchHackerEarth,
  hack2skill: fetchHack2skill,
};

/** Drop events you can no longer join, remove cross-listed duplicates, sort by deadline. */
export function finalize(all: Hackathon[], now = new Date()): Hackathon[] {
  const live = all
    .filter((h) => !isClosed(h, +now))
    .map((h) => ({
      ...h,
      // One spelling per country ("IN" → "India"), and a guess from the location text when the platform gives none.
      country: h.mode === "online" ? undefined : normalizeCountry(h.country) ?? inferCountry(h.location),
    }));
  return mergeDuplicates(live).sort((a, b) => {
    const da = a.deadline ? +new Date(a.deadline) : Infinity;
    const db = b.deadline ? +new Date(b.deadline) : Infinity;
    return da - db;
  });
}

const DAY = 86400000;
/** Two listings are the same event if any of their dates are this close. */
const SAME_EVENT_WINDOW = 10 * DAY;

/** "HoyaHacks 2027" and "HoyaHacks" are the same name. */
export function eventKey(title: string): string {
  return titleKey(title).replace(/20\d\d$/, "") || titleKey(title);
}

function datesOf(h: Hackathon): number[] {
  return [h.startDate, h.endDate, h.deadline].filter(Boolean).map((s) => +new Date(s!)).filter((t) => !isNaN(t));
}

export function sameEvent(a: Hackathon, b: Hackathon): boolean {
  if (a.source === b.source) return false;
  if (eventKey(a.title) !== eventKey(b.title)) return false;
  const da = datesOf(a), db = datesOf(b);
  return da.some((x) => db.some((y) => Math.abs(x - y) <= SAME_EVENT_WINDOW));
}

/** Which listing becomes the main row: the one with the most real info. MLH's deadline is only the start date. */
function score(h: Hackathon): number {
  return (
    (h.source === "mlh" ? 0 : 2) +
    (h.prizeUSD ? 2 : 0) +
    (h.startDate ? 1 : 0) +
    (h.image ? 1 : 0) +
    (h.participants ? 1 : 0) +
    (h.teamMin !== undefined ? 1 : 0)
  );
}

/**
 * Same event listed on several platforms becomes one row. The richest listing is the main one,
 * its gaps are filled from the others, and the others are kept as `alternates` so the user can pick where to apply.
 */
export function mergeDuplicates(list: Hackathon[]): Hackathon[] {
  const groups: Hackathon[][] = [];
  const byKey = new Map<string, Hackathon[][]>();
  for (const h of list) {
    const k = eventKey(h.title);
    const candidates = byKey.get(k) ?? [];
    const group = candidates.find((g) => g.every((x) => sameEvent(x, h)));
    if (group) group.push(h);
    else {
      const g = [h];
      groups.push(g);
      byKey.set(k, [...candidates, g]);
    }
  }
  return groups.map((g) => {
    if (g.length === 1) return g[0];
    const [main, ...others] = [...g].sort((a, b) => score(b) - score(a));
    const merged: Hackathon = { ...main };
    const fill = <K extends keyof Hackathon>(k: K) => {
      if (merged[k] !== undefined) return;
      const from = others.find((o) => o[k] !== undefined);
      if (from) merged[k] = from[k];
    };
    (["organizer", "tagline", "image", "startDate", "endDate", "country",
      "teamMin", "teamMax", "participants", "soloAllowed", "beginnerFriendly", "freeEntry", "hasCashPrize"] as const)
      .forEach(fill);
    // Prize fields travel together, so a "$" text never gets paired with another listing's currency.
    if (!merged.prizeText) {
      const p = others.find((o) => o.prizeText);
      if (p) Object.assign(merged, { prizeText: p.prizeText, prizeUSD: p.prizeUSD, prizeCurrency: p.prizeCurrency });
    }
    if (merged.mode !== "online" && !merged.location) merged.location = others.find((o) => o.location)?.location;
    merged.themes = [...new Set(g.flatMap((h) => h.themes))];
    merged.tags = [...new Set(g.flatMap((h) => h.tags))];
    merged.alternates = others.map((o) => ({ id: o.id, source: o.source, url: o.url }));
    return merged;
  });
}

export async function buildFeed(): Promise<FeedResponse> {
  const ids = Object.keys(FETCHERS) as (keyof typeof FETCHERS)[];
  const settled = await Promise.allSettled(ids.map((id) => FETCHERS[id]()));
  const sources: SourceReport[] = [];
  const all: Hackathon[] = [];
  settled.forEach((r, i) => {
    const id = ids[i];
    if (r.status === "fulfilled") {
      all.push(...r.value.items);
      const { warnings } = r.value;
      sources.push({ id, name: SOURCE_NAMES[id], ok: true, count: r.value.items.length, ...(warnings.length ? { warnings } : {}) });
    } else {
      sources.push({ id, name: SOURCE_NAMES[id], ok: false, count: 0, error: String(r.reason?.message ?? r.reason) });
    }
  });
  const now = new Date();
  const programs = loadPrograms();
  // Company programs open on their own sites join the list; every listing of a program gets its perks.
  const hackathons = attachPrograms(finalize([...all, ...programEvents(programs, now)], now), programs);
  sources.push({ id: "company", name: SOURCE_NAMES.company, ok: true, count: 0 });
  for (const s of sources) s.count = hackathons.filter((h) => sourcesOf(h).includes(s.id)).length;
  return { updatedAt: now.toISOString(), hackathons, sources, programs: programViews(programs, hackathons, now), programsCheckedAt: PROGRAMS_CHECKED_AT };
}

// Simple in-memory cache per server instance (the CDN cache in the route does the heavy lifting).
let memo: { at: number; data: FeedResponse } | null = null;
let inflight: Promise<FeedResponse> | null = null;
/** A complete feed is kept for an hour; one with a failed or partial source only for 10 minutes, so it heals fast. */
export const FULL_TTL_S = 60 * 60;
export const DEGRADED_TTL_S = 10 * 60;
const ttlMs = (feed: FeedResponse) => (isDegraded(feed) ? DEGRADED_TTL_S : FULL_TTL_S) * 1000;

export async function getFeed(): Promise<FeedResponse> {
  if (memo && Date.now() - memo.at < ttlMs(memo.data)) return memo.data;
  if (!inflight) {
    inflight = buildFeed()
      .then((data) => {
        if (data.hackathons.length) memo = { at: Date.now(), data };
        return data;
      })
      .finally(() => (inflight = null));
  }
  return inflight;
}
