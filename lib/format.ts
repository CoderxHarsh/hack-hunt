import type { Hackathon } from "./types";

const DAY = 86400000;

export interface Countdown {
  big: string;
  unit: string;
  tone: "urgent" | "soon" | "calm" | "none";
}

export function countdown(h: Hackathon, now = Date.now()): Countdown {
  if (!h.deadline) return { big: "—", unit: "no deadline listed", tone: "none" };
  const ms = +new Date(h.deadline) - now;
  // Closed events are filtered out before render; this only covers the minute between checks.
  if (ms <= 0) return { big: "Closed", unit: "registration closed", tone: "none" };
  const label = (h.source === "mlh" ? "until it starts" : "to apply") + (h.deadlineApprox ? " (approx.)" : "");
  if (ms < DAY) {
    const hrs = Math.max(1, Math.round(ms / 3600000));
    return { big: `${hrs}h`, unit: label, tone: "urgent" };
  }
  const days = Math.ceil(ms / DAY);
  if (days > 60) return { big: shortDate(h.deadline, h.allDay), unit: label, tone: "calm" };
  return { big: `${days}d`, unit: label, tone: days <= 3 ? "urgent" : days <= 7 ? "soon" : "calm" };
}

/** Audience is India for now: every real timestamp is shown in IST, whatever the visitor's own clock says. */
export const TIME_ZONE = "Asia/Kolkata";
const IST_OFFSET = 330 * 60000; // India has no daylight saving: always UTC+5:30
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * The date's calendar fields in IST, or in UTC for calendar-only dates (Devpost, MLH store those as UTC midnight).
 * Plain arithmetic instead of Intl, so the server-rendered HTML and the browser produce exactly the same text
 * (ICU versions differ on details like "am" vs "AM", which would break hydration).
 */
function fields(iso: string, allDay = false) {
  const d = new Date(+new Date(iso) + (allDay ? 0 : IST_OFFSET));
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), day: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes() };
}

/** "5 Dec" */
export function shortDate(iso: string, allDay = false): string {
  const f = fields(iso, allDay);
  return `${f.day} ${MON[f.m]}`;
}

/** "5 Dec 2026, 11:30 pm IST" */
export function fullDateTime(iso: string): string {
  const f = fields(iso);
  const h12 = f.h % 12 || 12;
  return `${f.day} ${MON[f.m]} ${f.y}, ${h12}:${String(f.min).padStart(2, "0")} ${f.h < 12 ? "am" : "pm"} IST`;
}

/** "Jun 2027" for a calendar date. */
export function monthYear(iso: string): string {
  const f = fields(iso, true);
  return `${MON[f.m]} ${f.y}`;
}

function yearOf(iso: string, allDay?: boolean): number {
  return fields(iso, allDay).y;
}

/** Indian digit grouping without Intl: 1234567 → "12,34,567". */
export function groupIN(n: number): string {
  const s = String(Math.round(Math.abs(n)));
  const last3 = s.slice(-3), rest = s.slice(0, -3);
  const grouped = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${last3}` : last3;
  return (n < 0 ? "-" : "") + grouped;
}

export function dateRange(h: Hackathon): string | undefined {
  const s = h.startDate, e = h.endDate;
  if (s && e) {
    const a = shortDate(s, h.allDay), b = shortDate(e, h.allDay);
    const year = yearOf(e, h.allDay);
    return a === b ? `${a} ${year}` : `${a} – ${b} ${year}`;
  }
  if (e) return `Ends ${shortDate(e, h.allDay)}`;
  return undefined;
}

export function teamLabel(h: Hackathon): string | undefined {
  const { teamMin: a, teamMax: b } = h;
  if (!a && !b) return undefined;
  if (b === 1) return "Solo";
  if (a && b && a !== b) return `Team ${a}–${b}`;
  return `Team of ${b ?? a}`;
}

/** Rough rate, also used by toUSD() in lib/util.ts. Prizes are shown as "≈ ₹…" so precision doesn't matter. */
export const INR_PER_USD = 84;

/** ₹8,40,000 → "₹8.4 lakh", ₹1,20,00,000 → "₹1.2 crore", ₹50,000 → "₹50,000". */
export function inrShort(n: number): string {
  const one = (x: number) => (x >= 100 ? Math.round(x).toString() : x.toFixed(1).replace(/\.0$/, ""));
  if (n >= 1e7) return `₹${one(n / 1e7)} crore`;
  if (n >= 1e5) return `₹${one(n / 1e5)} lakh`;
  return `₹${groupIN(n)}`;
}

export interface PrizeView {
  /** What goes in big type: always rupees when we can convert. */
  main: string;
  /** The amount as the organiser wrote it, when it wasn't in rupees. */
  original?: string;
}

export function prizeView(h: Hackathon): PrizeView | undefined {
  if (!h.prizeText) return undefined;
  if (h.prizeCurrency === "INR" || !h.prizeUSD) return { main: h.prizeText };
  return { main: `≈ ${inrShort(h.prizeUSD * INR_PER_USD)}`, original: h.prizeText };
}

/** ["A"] → "A", ["A","B"] → "A and B", ["A","B","C"] → "A, B and C" */
export function listJoin(items: string[]): string {
  return items.length <= 2 ? items.join(" and ") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function compact(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n);
}

export function calendarUrl(h: Hackathon): string | undefined {
  if (!h.deadline) return undefined;
  const end = new Date(h.deadline);
  const start = new Date(+end - 60 * 60 * 1000);
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: `Deadline: ${h.title}`,
    dates: `${fmt(start)}/${fmt(end)}`,
    details: `Apply here: ${h.url}`,
  });
  return `https://calendar.google.com/calendar/render?${p}`;
}
