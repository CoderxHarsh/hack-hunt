import type { Hackathon, Mode } from "../types";
import { MONTHS, clean, getJSON, pool, stripHtml, toUSD } from "../util";

const BASE = "https://devpost.com/api/hackathons?status[]=upcoming&status[]=open";
const MAX_PAGES = 30;

/**
 * Parses Devpost's "submission_period_dates" strings, e.g.
 *  "Oct 30 - Dec 04, 2026" | "Dec 05 - 06, 2026" | "Nov 11, 2026 - Jan 11, 2027" | "Dec 05, 2026"
 */
export function parseDevpostDates(s: string): { start?: string; end?: string } {
  const parts = s.split(" - ").map((p) => p.trim());
  const re = /^([A-Za-z]{3})?\s*(\d{1,2})(?:,\s*(\d{4}))?$/;
  const right = parts[parts.length - 1].match(re);
  const left = parts[0].match(re);
  if (!right || !left || !right[3]) return {};
  const endYear = Number(right[3]);
  const leftMonth = left[1] ? MONTHS[left[1].toLowerCase()] : undefined;
  const endMonth = right[1] ? MONTHS[right[1].toLowerCase()] : leftMonth;
  if (leftMonth === undefined || endMonth === undefined) return {};
  let startYear = left[3] ? Number(left[3]) : endYear;
  if (!left[3] && leftMonth > endMonth) startYear = endYear - 1;
  const start = new Date(Date.UTC(startYear, leftMonth, Number(left[2])));
  const end = new Date(Date.UTC(endYear, endMonth, Number(right[2]), 23, 59));
  return { start: start.toISOString(), end: end.toISOString() };
}

export function parseDevpostPrize(raw?: string): { text?: string; usd?: number } {
  if (!raw) return {};
  const text = stripHtml(raw);
  const amount = Number(text.replace(/[^0-9.]/g, ""));
  if (!amount) return {};
  let cur = "USD";
  if (text.includes("£")) cur = "GBP";
  else if (text.includes("€")) cur = "EUR";
  else if (text.includes("₹")) cur = "INR";
  else if (/CAD/.test(text)) cur = "CAD";
  else if (/AUD/.test(text)) cur = "AUD";
  return { text, usd: toUSD(amount, cur) };
}

export function normalizeDevpost(h: any): Hackathon {
  const loc: string = h.displayed_location?.location ?? "";
  const online = h.displayed_location?.icon === "globe";
  let mode: Mode = online ? "online" : "in-person";
  if (!online && /online|virtual|hybrid/i.test(loc)) mode = "hybrid";
  const { start, end } = parseDevpostDates(h.submission_period_dates ?? "");
  const prize = parseDevpostPrize(h.prize_amount);
  const themes: string[] = (h.themes ?? []).map((t: any) => t.name);
  const tags: string[] = [];
  if (themes.includes("Beginner Friendly")) tags.push("Beginner friendly");
  if (h.invite_only) tags.push("Invite only");
  const thumb: string | undefined = h.thumbnail_url;
  return {
    id: `devpost-${h.id}`,
    source: "devpost",
    title: clean(h.title) ?? "Untitled",
    url: h.url,
    organizer: clean(h.organization_name),
    image: thumb && !thumb.includes("placeholder") ? (thumb.startsWith("//") ? `https:${thumb}` : thumb) : undefined,
    mode,
    location: online ? "Online" : clean(loc),
    startDate: start,
    endDate: end,
    deadline: end,
    allDay: true,
    status: h.open_state === "open" ? "open" : "upcoming",
    prizeText: prize.usd ? prize.text : undefined,
    prizeUSD: prize.usd,
    themes: themes.filter((t) => t !== "Beginner Friendly"),
    tags,
    participants: h.registrations_count,
    inviteOnly: !!h.invite_only,
  };
}

export async function fetchDevpost(): Promise<Hackathon[]> {
  const first = await getJSON(`${BASE}&page=1`);
  const perPage = first.meta?.per_page || 9;
  const pages = Math.min(MAX_PAGES, Math.ceil((first.meta?.total_count ?? 0) / perPage));
  const rest = await pool(
    Array.from({ length: Math.max(0, pages - 1) }, (_, i) => i + 2),
    6,
    (p) => getJSON(`${BASE}&page=${p}`).catch(() => ({ hackathons: [] })),
  );
  return [first, ...rest].flatMap((r: any) => r.hackathons ?? []).map(normalizeDevpost);
}
