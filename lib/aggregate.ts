import type { FeedResponse, Hackathon, SourceId, SourceReport } from "./types";
import { SOURCE_NAMES } from "./types";
import { titleKey } from "./util";
import { fetchDevpost } from "./sources/devpost";
import { fetchDevfolio } from "./sources/devfolio";
import { fetchUnstop } from "./sources/unstop";
import { fetchMlh } from "./sources/mlh";
import { fetchHackerEarth } from "./sources/hackerearth";

const FETCHERS: Record<SourceId, () => Promise<Hackathon[]>> = {
  devpost: fetchDevpost,
  mlh: fetchMlh,
  devfolio: fetchDevfolio,
  unstop: fetchUnstop,
  hackerearth: fetchHackerEarth,
};

/** Drop finished events, refresh status and remove cross-listed duplicates. */
export function finalize(all: Hackathon[], now = new Date()): Hackathon[] {
  const t = +now;
  const live = all.filter((h) => {
    const end = h.endDate ?? h.deadline;
    return !end || +new Date(end) >= t;
  });
  for (const h of live) {
    const started = h.startDate && +new Date(h.startDate) <= t;
    const deadlinePassed = h.deadline && +new Date(h.deadline) < t;
    if (h.status === "upcoming" && started) h.status = "ongoing";
    if (h.status === "open" && deadlinePassed) h.status = "ongoing";
  }
  // Same event listed on two platforms: keep the one with more info.
  const byKey = new Map<string, Hackathon>();
  const score = (h: Hackathon) =>
    (h.prizeUSD ? 2 : 0) + (h.startDate ? 1 : 0) + (h.image ? 1 : 0) + (h.participants ? 1 : 0);
  for (const h of live) {
    const k = titleKey(h.title);
    const prev = byKey.get(k);
    if (!prev || score(h) > score(prev)) byKey.set(k, h);
  }
  return [...byKey.values()].sort((a, b) => {
    const da = a.deadline ? +new Date(a.deadline) : Infinity;
    const db = b.deadline ? +new Date(b.deadline) : Infinity;
    return da - db;
  });
}

export async function buildFeed(): Promise<FeedResponse> {
  const ids = Object.keys(FETCHERS) as SourceId[];
  const settled = await Promise.allSettled(ids.map((id) => FETCHERS[id]()));
  const sources: SourceReport[] = [];
  const all: Hackathon[] = [];
  settled.forEach((r, i) => {
    const id = ids[i];
    if (r.status === "fulfilled") {
      all.push(...r.value);
      sources.push({ id, name: SOURCE_NAMES[id], ok: true, count: r.value.length });
    } else {
      sources.push({ id, name: SOURCE_NAMES[id], ok: false, count: 0, error: String(r.reason?.message ?? r.reason) });
    }
  });
  const hackathons = finalize(all);
  for (const s of sources) s.count = hackathons.filter((h) => h.source === s.id).length;
  return { updatedAt: new Date().toISOString(), hackathons, sources };
}

// Simple in-memory cache per server instance (the CDN cache in the route does the heavy lifting).
let memo: { at: number; data: FeedResponse } | null = null;
let inflight: Promise<FeedResponse> | null = null;
const TTL = 60 * 60 * 1000;

export async function getFeed(): Promise<FeedResponse> {
  if (memo && Date.now() - memo.at < TTL) return memo.data;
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
