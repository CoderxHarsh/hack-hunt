import type { Hackathon } from "./types";

const DAY = 86400000;

export interface Countdown {
  big: string;
  unit: string;
  tone: "urgent" | "soon" | "calm" | "live" | "none";
}

export function countdown(h: Hackathon, now = Date.now()): Countdown {
  if (h.status === "ongoing" && h.source === "mlh") return { big: "Live", unit: "happening now", tone: "live" };
  if (!h.deadline) return { big: "—", unit: "no deadline listed", tone: "none" };
  const ms = +new Date(h.deadline) - now;
  const label = h.source === "mlh" ? "until it starts" : h.status === "ongoing" ? "until it ends" : "to apply";
  if (ms < 0) return { big: "Live", unit: "happening now", tone: "live" };
  if (ms < DAY) {
    const hrs = Math.max(1, Math.round(ms / 3600000));
    return { big: `${hrs}h`, unit: label, tone: "urgent" };
  }
  const days = Math.ceil(ms / DAY);
  if (days > 60) return { big: shortDate(h.deadline, h.allDay), unit: label, tone: "calm" };
  return { big: `${days}d`, unit: label, tone: days <= 3 ? "urgent" : days <= 7 ? "soon" : "calm" };
}

export function shortDate(iso: string, allDay = false): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    ...(allDay ? { timeZone: "UTC" } : {}),
  });
}

export function dateRange(h: Hackathon): string | undefined {
  const s = h.startDate, e = h.endDate;
  if (s && e) {
    const a = shortDate(s, h.allDay), b = shortDate(e, h.allDay);
    const year = new Date(e).getFullYear();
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
