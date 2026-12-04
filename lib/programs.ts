/**
 * Company and government hackathon programs (data/company-programs.json): events that register on the
 * company's own site, so the platform adapters never see them. Pure functions only: no JSON import here, so
 * client components can use the labels without shipping the data file (lib/programs-data.ts loads it).
 */
import type { Alternate, Hackathon, Mode } from "./types";

export type Perk = "interview" | "ppi" | "internship" | "job" | "cash" | "grant";

export const PERK_LABEL: Record<Perk, string> = {
  interview: "Interview",
  ppi: "PPI",
  internship: "Internship",
  job: "Job offer",
  cash: "Cash prize",
  grant: "Grant",
};

/** Perks that lead to a job conversation, for the "leads to an interview" filter. */
export const HIRING_PERKS: Perk[] = ["interview", "ppi", "internship", "job"];

export interface Program {
  id: string;
  company: string;
  program: string;
  org: "company" | "government";
  url: string;
  region: "india" | "global";
  mode: Mode;
  eligibility: string;
  perks: Perk[];
  perksNote?: string;
  perksSource?: string;
  /** Months (1-12) registration usually runs, in calendar order from the first month (may wrap: [11, 12, 1, 2]). */
  opensIn: number[];
  lastEdition: string;
  source: string;
  /** Each rule: phrases that must all appear (lowercase) in a listing's title + organiser. */
  match: string[][];
  exclude?: string[];
  /** An edition open right now (added by hand or by the daily checker). */
  current?: { deadline?: string; deadlineApprox?: boolean; applyUrl?: string; checkedAt: string };
}

/** What a hackathon row knows about its program. */
export interface CompanyTag {
  programId: string;
  company: string;
  program: string;
  perks: Perk[];
  perksNote?: string;
  perksSource?: string;
}

/** A program as the /companies page shows it. */
export interface ProgramView {
  id: string;
  company: string;
  program: string;
  org: Program["org"];
  url: string;
  region: Program["region"];
  mode: Mode;
  eligibility: string;
  perks: Perk[];
  perksNote?: string;
  perksSource?: string;
  lastEdition: string;
  source: string;
  /** "Jun – Jul" */
  opensLabel: string;
  state: "open" | "upcoming";
  /** open: the event in the feed (apply there, track it). */
  eventId?: string;
  deadline?: string;
  /** upcoming: first day of the next month it usually opens, and whether that is this month or next. */
  nextOpens?: string;
  soon?: boolean;
}

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function opensLabel(months: number[]): string {
  if (!months.length) return "Dates vary";
  const first = MONTH[months[0] - 1], last = MONTH[months[months.length - 1] - 1];
  return first === last ? first : `${first} – ${last}`;
}

export function tagOf(p: Program): CompanyTag {
  return { programId: p.id, company: p.company, program: p.program, perks: p.perks, perksNote: p.perksNote, perksSource: p.perksSource };
}

const companyId = (p: Program) => `company-${p.id}`;

export function programMatches(p: Program, h: Hackathon): boolean {
  if (h.id === companyId(p)) return true;
  const text = `${h.title} ${h.organizer ?? ""}`.toLowerCase();
  if (p.exclude?.some((x) => text.includes(x))) return false;
  return p.match.some((rule) => rule.every((phrase) => text.includes(phrase)));
}

/** A row for a program that is open right now on its own site. Skipped once its deadline has passed. */
export function programEvents(programs: Program[], now = new Date()): Hackathon[] {
  const out: Hackathon[] = [];
  for (const p of programs) {
    const c = p.current;
    if (!c) continue;
    if (c.deadline && +new Date(c.deadline) <= +now) continue;
    out.push({
      id: companyId(p),
      source: "company",
      title: `${p.company} ${p.program}`,
      url: c.applyUrl ?? p.url,
      organizer: p.company,
      mode: p.mode,
      location: p.mode === "online" ? "Online" : undefined,
      country: p.region === "india" && p.mode !== "online" ? "India" : undefined,
      deadline: c.deadline,
      deadlineApprox: c.deadlineApprox,
      // Without a published time the deadline is a calendar date: show it as that day, not shifted into IST.
      allDay: c.deadlineApprox || undefined,
      status: "open",
      themes: [],
      tags: [],
      company: tagOf(p),
    });
  }
  return out;
}

/**
 * Tag every listing that belongs to a program (perks, company), add the company's own page as an extra place
 * to apply, and drop our own company row when a platform already lists the same program (the platform row has
 * more detail; the company link rides along as an alternate).
 */
export function attachPrograms(list: Hackathon[], programs: Program[]): Hackathon[] {
  const tagged = list.map((h) => {
    const p = programs.find((x) => programMatches(x, h));
    if (!p) return h;
    const alt: Alternate = { id: companyId(p), source: "company", url: p.url };
    const alternates =
      h.source === "company" || h.alternates?.some((a) => a.id === alt.id) ? h.alternates : [...(h.alternates ?? []), alt];
    return { ...h, company: tagOf(p), alternates };
  });
  const listedOnPlatform = new Set(tagged.filter((h) => h.source !== "company" && h.company).map((h) => h.company!.programId));
  return tagged.filter((h) => !(h.source === "company" && listedOnPlatform.has(h.company!.programId)));
}

/** First day of the next month the program usually opens (this month counts), as an ISO date. */
export function nextOpening(opensIn: number[], now = new Date()): { date: string; soon: boolean } | undefined {
  if (!opensIn.length) return undefined;
  const m = now.getUTCMonth(); // 0-11
  for (let k = 0; k < 12; k++) {
    const mm = (m + k) % 12;
    if (opensIn.includes(mm + 1)) {
      const year = now.getUTCFullYear() + Math.floor((m + k) / 12);
      return { date: new Date(Date.UTC(year, mm, 1)).toISOString(), soon: k <= 1 };
    }
  }
  return undefined;
}

export function programViews(programs: Program[], list: Hackathon[], now = new Date()): ProgramView[] {
  return programs.map((p) => {
    const ev = list.find((h) => h.company?.programId === p.id);
    const base = {
      id: p.id, company: p.company, program: p.program, org: p.org, url: p.url, region: p.region, mode: p.mode,
      eligibility: p.eligibility, perks: p.perks, perksNote: p.perksNote, perksSource: p.perksSource,
      lastEdition: p.lastEdition, source: p.source, opensLabel: opensLabel(p.opensIn),
    };
    if (ev) return { ...base, state: "open" as const, eventId: ev.id, deadline: ev.deadline };
    const next = nextOpening(p.opensIn, now);
    return { ...base, state: "upcoming" as const, nextOpens: next?.date, soon: next?.soon };
  });
}

/** A not-yet-open program as a hackathon-shaped item, so it can be saved to the tracker. */
export function programAsHackathon(v: ProgramView): Hackathon {
  return {
    id: `company-${v.id}`,
    source: "company",
    title: `${v.company} ${v.program}`,
    url: v.url,
    organizer: v.company,
    mode: v.mode,
    status: "upcoming",
    themes: [],
    tags: [],
    company: { programId: v.id, company: v.company, program: v.program, perks: v.perks, perksNote: v.perksNote, perksSource: v.perksSource },
    opensHint: `Usually opens ${v.opensLabel}`,
  };
}
