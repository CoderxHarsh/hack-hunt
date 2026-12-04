import type { Hackathon, Mode, SourceResult } from "../types";
import { MONTHS, clean, fetchPaged, getJSON, stripHtml, toUSD } from "../util";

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

/** Most specific first: "$CAD" and "CA$" must not be read as plain "$". */
const CURRENCIES: [RegExp, string][] = [
  [/\bCAD\b|CA\$|C\$/, "CAD"],
  [/\bAUD\b|A\$/, "AUD"],
  [/\bSGD\b|S\$/, "SGD"],
  [/\bINR\b|₹|\bRs\.?/i, "INR"],
  [/\bGBP\b|£/, "GBP"],
  [/\bEUR\b|€/, "EUR"],
  [/\bJPY\b|¥/, "JPY"],
  [/\bUSD\b|US\$|\$/, "USD"],
];

/**
 * Devpost's prize_amount is HTML like `$<span data-currency-value>10,000</span>`. Only the first amount is read
 * (stripping every non-digit used to glue "$5,000 + 2 x $1000" into one huge number). Unknown currency → no USD value.
 */
export function parseDevpostPrize(raw?: string): { text?: string; amount?: number; currency?: string; usd?: number } {
  if (!raw) return {};
  const text = stripHtml(raw).replace(/\s+/g, " ").trim();
  const m = text.match(/(\d[\d,]*(?:\.\d+)?)\s*([kKmM])?\b/);
  if (!m) return { text };
  let amount = Number(m[1].replace(/,/g, ""));
  if (m[2]) amount *= /k/i.test(m[2]) ? 1e3 : 1e6;
  const currency = CURRENCIES.find(([re]) => re.test(text))?.[1];
  return { text, amount, currency, usd: currency && amount ? toUSD(amount, currency) : undefined };
}

/**
 * Devpost only gives dates, but also "about 9 hours left" (Rails distance_of_time_in_words). Inside the last day
 * that pins the deadline to within ~30 minutes; for "N days left" the date is all we have.
 */
const QUARTER_HOUR = 15 * 60000;

export function parseTimeLeft(s: string | undefined, now: Date): number | undefined {
  const m = s?.trim().match(/^(?:about |less than |over |almost )?(an?|\d+) (minute|hour)s? left$/i);
  if (!m) return undefined;
  const n = /^an?$/i.test(m[1]) ? 1 : Number(m[1]);
  const at = +now + n * (m[2].toLowerCase() === "hour" ? 3600000 : 60000);
  // "about N hours" is only good to ±30 min; snap to the quarter hour so it doesn't look falsely exact.
  return m[2].toLowerCase() === "hour" ? Math.round(at / QUARTER_HOUR) * QUARTER_HOUR : at;
}

/** `fetchedAt` anchors "N hours left"; pass it explicitly (Array.map would pass the index). */
export function normalizeDevpost(h: any, fetchedAt: Date = new Date()): Hackathon {
  if (!(fetchedAt instanceof Date)) fetchedAt = new Date();
  const loc: string = h.displayed_location?.location ?? "";
  const online = h.displayed_location?.icon === "globe";
  let mode: Mode = online ? "online" : "in-person";
  if (!online && /online|virtual|hybrid/i.test(loc)) mode = "hybrid";
  const { start, end } = parseDevpostDates(h.submission_period_dates ?? "");
  const prize = parseDevpostPrize(h.prize_amount);
  const themes: string[] = (h.themes ?? []).map((t: any) => t.name);
  const tags: string[] = [];
  if (h.invite_only) tags.push("Invite only");
  const thumb: string | undefined = h.thumbnail_url;
  const soon = parseTimeLeft(h.time_left_to_submission, fetchedAt);
  // Trust "N hours left" unless it disagrees with the listed end date by more than a day.
  const deadline = soon && end && soon <= +new Date(end) + 86400000 ? new Date(soon).toISOString() : end;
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
    deadline,
    deadlineApprox: true,
    allDay: true,
    status: h.open_state === "open" ? "open" : "upcoming",
    prizeText: prize.amount ? prize.text : undefined,
    prizeCurrency: prize.amount ? prize.currency : undefined,
    prizeUSD: prize.usd,
    // "£0" means no cash; a missing amount means we don't know.
    hasCashPrize: prize.amount !== undefined ? prize.amount > 0 : undefined,
    // Devpost tags beginner events; an untagged event may still welcome beginners, so absent = unknown.
    beginnerFriendly: themes.includes("Beginner Friendly") || undefined,
    themes: themes.filter((t) => t !== "Beginner Friendly"),
    tags,
    participants: h.registrations_count,
    inviteOnly: !!h.invite_only,
  };
}

export async function fetchDevpost(): Promise<SourceResult> {
  const fetchedAt = new Date();
  const first = await getJSON(`${BASE}&page=1`);
  const perPage = first.meta?.per_page || 9;
  const { responses, warnings } = await fetchPaged({
    first,
    totalPages: Math.ceil((first.meta?.total_count ?? 0) / perPage),
    max: MAX_PAGES,
    concurrency: 6,
    get: (p) => getJSON(`${BASE}&page=${p}`),
  });
  const items = responses.flatMap((r: any) => r.hackathons ?? []).map((h: any) => normalizeDevpost(h, fetchedAt));
  return { items, warnings };
}
