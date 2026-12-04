import type { Hackathon, Mode, SourceId, Status } from "./types";
import { SOURCE_NAMES, hasMark, sourcesOf } from "./types";
import { isClosed } from "./status";

export type SortKey = "deadline" | "start" | "prize" | "popular";
export type Tab = "all" | "saved" | "applied";

export interface Filters {
  q: string;
  modes: Mode[];
  statuses: Status[];
  sources: SourceId[];
  country: string;
  theme: string;
  within: number; // days, 0 = any
  cashOnly: boolean;
  soloOnly: boolean;
  beginner: boolean;
  hideInvite: boolean;
  hidePaid: boolean;
  sort: SortKey;
  tab: Tab;
}

export const DEFAULT_FILTERS: Filters = {
  q: "",
  modes: [],
  statuses: [],
  sources: [],
  country: "",
  theme: "",
  within: 0,
  cashOnly: false,
  soloOnly: false,
  beginner: false,
  hideInvite: true,
  hidePaid: false,
  sort: "deadline",
  tab: "all",
};

const LIST_KEYS = ["modes", "statuses", "sources"] as const;
const ALLOWED: Record<(typeof LIST_KEYS)[number], readonly string[]> = {
  modes: ["online", "in-person", "hybrid"] satisfies Mode[],
  statuses: ["open", "upcoming"] satisfies Status[],
  sources: Object.keys(SOURCE_NAMES),
};
const BOOL_KEYS = ["cashOnly", "soloOnly", "beginner", "hideInvite", "hidePaid"] as const;

export function filtersToQuery(f: Filters): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  for (const k of LIST_KEYS) if (f[k].length) p.set(k, f[k].join(","));
  if (f.country) p.set("country", f.country);
  if (f.theme) p.set("theme", f.theme);
  if (f.within) p.set("within", String(f.within));
  for (const k of BOOL_KEYS) if (f[k] !== DEFAULT_FILTERS[k]) p.set(k, f[k] ? "1" : "0");
  if (f.sort !== "deadline") p.set("sort", f.sort);
  if (f.tab !== "all") p.set("tab", f.tab);
  return p.toString();
}

export function filtersFromQuery(search: string): Filters {
  const p = new URLSearchParams(search);
  const f: Filters = { ...DEFAULT_FILTERS };
  f.q = p.get("q") ?? "";
  for (const k of LIST_KEYS) {
    const v = p.get(k);
    // Drop unknown values (e.g. an old shared link with statuses=ongoing) instead of matching nothing.
    if (v) (f as any)[k] = v.split(",").filter((x) => (ALLOWED[k] as readonly string[]).includes(x));
  }
  f.country = p.get("country") ?? "";
  f.theme = p.get("theme") ?? "";
  f.within = Number(p.get("within") ?? 0) || 0;
  for (const k of BOOL_KEYS) {
    const v = p.get(k);
    if (v !== null) f[k] = v === "1";
  }
  const s = p.get("sort");
  if (s === "start" || s === "prize" || s === "popular") f.sort = s;
  const t = p.get("tab");
  if (t === "saved" || t === "applied") f.tab = t;
  return f;
}

function haystack(h: Hackathon): string {
  return [h.title, h.organizer, h.tagline, h.location, h.country, ...h.themes, ...h.tags]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

export function applyFilters(
  list: Hackathon[],
  f: Filters,
  marks: { saved: Set<string>; applied: Set<string> },
  now = Date.now(),
): Hackathon[] {
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
  const out = list.filter((h) => {
    if (isClosed(h, now)) return false;
    if (f.tab === "saved" && !hasMark(marks.saved, h)) return false;
    if (f.tab === "applied" && !hasMark(marks.applied, h)) return false;
    if (f.modes.length && !f.modes.includes(h.mode)) return false;
    if (f.statuses.length && !f.statuses.includes(h.status)) return false;
    if (f.sources.length && !sourcesOf(h).some((s) => f.sources.includes(s))) return false;
    if (f.country) {
      if (f.country === "__online") {
        if (h.mode !== "online") return false;
      } else if (countryOf(h) !== f.country) return false;
    }
    if (f.theme && !h.themes.includes(f.theme)) return false;
    if (f.within) {
      if (!h.deadline) return false;
      const ms = +new Date(h.deadline) - now;
      if (ms < 0 || ms > f.within * 86400000) return false;
    }
    if (f.cashOnly && !(h.prizeUSD && h.prizeUSD > 0)) return false;
    if (f.soloOnly && !(h.teamMin === undefined ? h.tags.includes("Solo allowed") : h.teamMin <= 1)) return false;
    if (f.beginner && !h.tags.some((t) => /beginner/i.test(t))) return false;
    if (f.hideInvite && h.inviteOnly) return false;
    if (f.hidePaid && h.tags.includes("Paid entry")) return false;
    if (words.length) {
      const hay = haystack(h);
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });

  const time = (s?: string) => (s ? +new Date(s) : Infinity);
  const sorters: Record<SortKey, (a: Hackathon, b: Hackathon) => number> = {
    deadline: (a, b) => time(a.deadline) - time(b.deadline),
    start: (a, b) => time(a.startDate ?? a.deadline) - time(b.startDate ?? b.deadline),
    prize: (a, b) => (b.prizeUSD ?? 0) - (a.prizeUSD ?? 0),
    popular: (a, b) => (b.participants ?? 0) - (a.participants ?? 0),
  };
  return out.sort(sorters[f.sort]);
}

const COUNTRY_ALIASES: Record<string, string> = {
  US: "United States", USA: "United States", "United States of America": "United States",
  CA: "Canada", IN: "India", GB: "United Kingdom", UK: "United Kingdom", DE: "Germany",
  FR: "France", ES: "Spain", IT: "Italy", NL: "Netherlands", AU: "Australia", SG: "Singapore",
  MX: "Mexico", BR: "Brazil", IE: "Ireland", JP: "Japan", NG: "Nigeria", PK: "Pakistan", AE: "United Arab Emirates",
};

export function countryOf(h: Hackathon): string | undefined {
  if (h.mode === "online") return undefined;
  const c = h.country?.trim();
  if (!c) return undefined;
  return COUNTRY_ALIASES[c] ?? c;
}
