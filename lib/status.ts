import type { Hackathon } from "./types";

/**
 * When the user can no longer get in: the registration deadline if we have one, else the event end.
 * Client-safe (no server imports) so the browser can re-check a cached feed.
 */
export function closesAt(h: Hackathon): number | undefined {
  const s = h.deadline ?? h.endDate;
  if (!s) return undefined;
  const t = +new Date(s);
  return isNaN(t) ? undefined : t;
}

export function isClosed(h: Hackathon, now = Date.now()): boolean {
  const t = closesAt(h);
  return t !== undefined && t <= now;
}
