import type { Hackathon, Mode, SourceId, Status } from "./types";
import { SOURCE_NAMES, sourcesOf } from "./types";
import { isClosed } from "./status";
import { HIRING_PERKS } from "./programs";

export type SortKey = "deadline" | "start" | "prize" | "popular";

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
  /** Only events run by a company or government program (lib/programs.ts). */
  companyOnly: boolean;
  /** Only events known to lead to an interview, PPI, internship or job offer. */
  hiring: boolean;
  sort: SortKey;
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
  companyOnly: false,
  hiring: false,
  sort: "deadline",
};

const LIST_KEYS = ["modes", "statuses", "sources"] as const;
const ALLOWED: Record<(typeof LIST_KEYS)[number], readonly string[]> = {
  modes: ["online", "in-person", "hybrid"] satisfies Mode[],
  statuses: ["open", "upcoming"] satisfies Status[],
  sources: Object.keys(SOURCE_NAMES),
};
const BOOL_KEYS = ["cashOnly", "soloOnly", "beginner", "hideInvite", "hidePaid", "companyOnly", "hiring"] as const;

export function filtersToQuery(f: Filters): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  for (const k of LIST_KEYS) if (f[k].length) p.set(k, f[k].join(","));
  if (f.country) p.set("country", f.country);
  if (f.theme) p.set("theme", f.theme);
  if (f.within) p.set("within", String(f.within));
  for (const k of BOOL_KEYS) if (f[k] !== DEFAULT_FILTERS[k]) p.set(k, f[k] ? "1" : "0");
  if (f.sort !== "deadline") p.set("sort", f.sort);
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
  return f;
}

function haystack(h: Hackathon): string {
  return [h.title, h.organizer, h.tagline, h.location, h.country, ...h.themes, ...h.tags]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

/** A "must have" the platform doesn't tell us about. Shown to the user as "check on the event page". */
export type Unknown = "country" | "deadline" | "cash prize" | "solo entry" | "beginner-friendly" | "entry fee";

export interface FilterResult {
  /** Known to match every filter. */
  sure: Hackathon[];
  /** Match everything we know, but the platform is silent on at least one "must have". Shown after `sure`. */
  unsure: { h: Hackathon; unknown: Unknown[] }[];
}

export function applyFilters(
  list: Hackathon[],
  f: Filters,
  now = Date.now(),
): FilterResult {
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
  const sure: Hackathon[] = [];
  const unsure: FilterResult["unsure"] = [];

  for (const h of list) {
    if (isClosed(h, now)) continue;
    if (f.modes.length && !f.modes.includes(h.mode)) continue;
    if (f.statuses.length && !f.statuses.includes(h.status)) continue;
    if (f.sources.length && !sourcesOf(h).some((s) => f.sources.includes(s))) continue;
    if (f.theme && !h.themes.includes(f.theme)) continue;
    if (f.hideInvite && h.inviteOnly) continue;
    if (f.companyOnly && !h.company) continue;
    // "Known to lead to": only programs whose perks we have a source for. Other events may too, but we can't say,
    // and putting all of them under "might match" would bury the ones we know.
    if (f.hiring && !h.company?.perks.some((p) => HIRING_PERKS.includes(p))) continue;
    if (words.length) {
      const hay = haystack(h);
      if (!words.every((w) => hay.includes(w))) continue;
    }

    // Yes/no filters: false drops the event, undefined (platform doesn't say) keeps it in the "unsure" group.
    const checks: [boolean, boolean | undefined, Unknown][] = [
      [!!f.country, h.mode === "online" ? false : h.country === undefined ? undefined : h.country === f.country, "country"],
      [!!f.within, withinDays(h, f.within, now), "deadline"],
      [f.cashOnly, (h.prizeUSD ?? 0) > 0 ? true : h.hasCashPrize, "cash prize"],
      [f.soloOnly, h.soloAllowed, "solo entry"],
      [f.beginner, h.beginnerFriendly, "beginner-friendly"],
      [f.hidePaid, h.freeEntry, "entry fee"],
    ];
    const unknown: Unknown[] = [];
    let fail = false;
    for (const [active, ok, label] of checks) {
      if (!active) continue;
      if (ok === false) fail = true;
      else if (ok === undefined) unknown.push(label);
    }
    if (fail) continue;
    if (unknown.length) unsure.push({ h, unknown });
    else sure.push(h);
  }

  const time = (s?: string) => (s ? +new Date(s) : Infinity);
  const sorters: Record<SortKey, (a: Hackathon, b: Hackathon) => number> = {
    deadline: (a, b) => time(a.deadline) - time(b.deadline),
    start: (a, b) => time(a.startDate ?? a.deadline) - time(b.startDate ?? b.deadline),
    prize: (a, b) => (b.prizeUSD ?? 0) - (a.prizeUSD ?? 0),
    popular: (a, b) => (b.participants ?? 0) - (a.participants ?? 0),
  };
  const by = sorters[f.sort];
  sure.sort(by);
  unsure.sort((a, b) => by(a.h, b.h));
  return { sure, unsure };
}

function withinDays(h: Hackathon, days: number, now: number): boolean | undefined {
  if (!h.deadline) return undefined;
  const ms = +new Date(h.deadline) - now;
  return ms >= 0 && ms <= days * 86400000;
}

/** Country for the filter list. Already normalised and inferred on the server (lib/geo.ts via finalize). */
export function countryOf(h: Hackathon): string | undefined {
  return h.mode === "online" ? undefined : h.country;
}
