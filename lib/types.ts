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
  /** Rough USD value, only used for sorting and the "cash prize" filter */
  prizeUSD?: number;
  themes: string[];
  tags: string[];
  teamMin?: number;
  teamMax?: number;
  participants?: number;
  inviteOnly?: boolean;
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

export const SOURCE_NAMES: Record<SourceId, string> = {
  devpost: "Devpost",
  mlh: "MLH",
  devfolio: "Devfolio",
  unstop: "Unstop",
  hackerearth: "HackerEarth",
};
