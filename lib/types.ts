import type { CompanyTag, ProgramView } from "./programs";

export type Mode = "online" | "in-person" | "hybrid";
/** open = taking registrations now, upcoming = registrations not open yet. Closed events are dropped. */
export type Status = "open" | "upcoming";
/** "company": a company or government program read from data/company-programs.json, not a platform. */
export type SourceId = "devpost" | "mlh" | "devfolio" | "unstop" | "hackerearth" | "hack2skill" | "company";

export interface Hackathon {
  id: string;
  source: SourceId;
  title: string;
  url: string;
  organizer?: string;
  tagline?: string;
  image?: string;
  mode: Mode;
  location?: string;
  country?: string;
  /** ISO strings */
  startDate?: string;
  endDate?: string;
  /** Last day to register / submit, ISO */
  deadline?: string;
  /** Dates are calendar days without a time (shown in UTC to avoid day shifts) */
  allDay?: boolean;
  status: Status;
  prizeText?: string;
  /** ISO code of the currency in prizeText (e.g. "INR", "USD"), when known. */
  prizeCurrency?: string;
  /** Rough USD value, only used for sorting and the "cash prize" filter */
  prizeUSD?: number;
  themes: string[];
  tags: string[];
  teamMin?: number;
  teamMax?: number;
  participants?: number;
  inviteOnly?: boolean;
  /**
   * Yes/no facts used by the "Must have" filters. `undefined` means the platform doesn't say:
   * such events are still shown, in a separate "check on the event page" group.
   */
  soloAllowed?: boolean;
  beginnerFriendly?: boolean;
  freeEntry?: boolean;
  hasCashPrize?: boolean;
  /** The exact deadline time isn't published by the platform (Devpost), so the countdown is approximate. */
  deadlineApprox?: boolean;
  /** Same event listed on other platforms (filled by finalize when it merges duplicates). */
  alternates?: Alternate[];
  /** Set when the event belongs to a company/government program (lib/programs.ts): company, perks. */
  company?: CompanyTag;
  /** Only on a not-yet-open program saved to the tracker: "Usually opens Jun – Jul". */
  opensHint?: string;
}

export interface Alternate {
  id: string;
  source: SourceId;
  url: string;
}

/** What every adapter's fetchX() returns. */
export interface SourceResult {
  items: Hackathon[];
  /** Non-fatal problems, e.g. "2 of 18 pages didn't load". Non-empty = the source is incomplete. */
  warnings: string[];
}

export interface SourceReport {
  id: SourceId;
  name: string;
  ok: boolean;
  count: number;
  error?: string;
  warnings?: string[];
}

/** A source failed or came back incomplete: cache for minutes, not an hour, and say so in the footer. */
export function isDegraded(feed: FeedResponse): boolean {
  return feed.sources.some((s) => !s.ok || (s.warnings?.length ?? 0) > 0);
}

export interface FeedResponse {
  updatedAt: string;
  hackathons: Hackathon[];
  sources: SourceReport[];
  /** Every company/government program: open (with its event) or coming up (with when it usually opens). */
  programs?: ProgramView[];
  /** When data/company-programs.json was last researched (YYYY-MM-DD). */
  programsCheckedAt?: string;
}

/** Every platform this event is listed on (main listing first). */
export function sourcesOf(h: Hackathon): SourceId[] {
  return [h.source, ...(h.alternates ?? []).map((a) => a.source)];
}

/** Every id this event is known by. Saved/Applied marks can sit on any of them (the main listing can change between refreshes). */
export function idsOf(h: Hackathon): string[] {
  return [h.id, ...(h.alternates ?? []).map((a) => a.id)];
}

export function hasMark(set: Set<string>, h: Hackathon): boolean {
  return idsOf(h).some((id) => set.has(id));
}

export const SOURCE_NAMES: Record<SourceId, string> = {
  devpost: "Devpost",
  mlh: "MLH",
  devfolio: "Devfolio",
  unstop: "Unstop",
  hackerearth: "HackerEarth",
  hack2skill: "Hack2skill",
  company: "Company site",
};
