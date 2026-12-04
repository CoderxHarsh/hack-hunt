export type Mode = "online" | "in-person" | "hybrid";
/** open = taking registrations now, upcoming = registrations not open yet. Closed events are dropped. */
export type Status = "open" | "upcoming";
export type SourceId = "devpost" | "mlh" | "devfolio" | "unstop" | "hackerearth";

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
}

export interface Alternate {
  id: string;
  source: SourceId;
  url: string;
}

export interface SourceReport {
  id: SourceId;
  name: string;
  ok: boolean;
  count: number;
  error?: string;
}

export interface FeedResponse {
  updatedAt: string;
  hackathons: Hackathon[];
  sources: SourceReport[];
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
};
