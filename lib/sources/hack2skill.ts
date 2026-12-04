import type { Hackathon, Mode, SourceResult } from "../types";
import { clean, getJSON } from "../util";

/**
 * Hack2skill runs many company-sponsored hackathons in India ("flagship" events) plus college ones ("community").
 * One public endpoint returns everything (no pagination). It gives registration dates, mode, team size and
 * entry fee, but no organiser, location, prize or event dates.
 */
const URL = "https://hack2skill.com/api/v1/innovator/public/event/list?page=1";

/** Trainings and talks listed next to hackathons. Company "challenges" are kept. */
const NOT_A_HACKATHON = /\b(boot ?camps?|workshops?|webinars?|masterclass|meetups?|bootcamp)\b/i;

const MODES: Record<string, Mode> = { VIRTUAL: "online", ONLINE: "online", HYBRID: "hybrid", IN_PERSON: "in-person", OFFLINE: "in-person" };

/** Drop tracking parameters (utm_*, sectionid, ...) from the apply link. */
function cleanUrl(raw: string): string {
  try {
    const u = new globalThis.URL(raw);
    for (const k of [...u.searchParams.keys()]) {
      if (/^utm_|^sectionid$|^isExternalLinkRedirection$/i.test(k)) u.searchParams.delete(k);
    }
    return u.toString();
  } catch {
    return raw;
  }
}

export function normalizeHack2skill(e: any, now = new Date()): Hackathon {
  const t = e.tags ?? {};
  const mode = MODES[String(t.mode?.value ?? "").toUpperCase()] ?? "online";
  const start = e.registrationStart ? +new Date(e.registrationStart) : undefined;
  const min = t.teamSize?.min, max = t.teamSize?.max;
  const ticket = String(t.ticket?.value ?? "").toUpperCase();
  return {
    id: `hack2skill-${e._id}`,
    source: "hack2skill",
    title: clean(e.title) ?? "Untitled",
    url: cleanUrl(e.customEventUrl || `https://hack2skill.com/event/${e.eventUrl}`),
    organizer: e.flag === "FLAGSHIP" ? "Hack2skill flagship event" : undefined,
    image: e.thumbnail || undefined,
    mode,
    location: mode === "online" ? "Online" : undefined,
    deadline: e.registrationEnd ?? undefined,
    status: start !== undefined && start > +now ? "upcoming" : "open",
    themes: [],
    tags: [],
    teamMin: typeof min === "number" ? min : undefined,
    teamMax: typeof max === "number" ? max : undefined,
    // Only when Hack2skill shows the count itself.
    participants: typeof t.registrations?.value === "number" && !t.registrations.isHidden ? t.registrations.value : undefined,
    soloAllowed: typeof min === "number" ? min <= 1 : undefined,
    freeEntry: ticket === "FREE" ? true : ticket === "PAID" ? false : undefined,
  };
}

export async function fetchHack2skill(): Promise<SourceResult> {
  const data = await getJSON(URL);
  const d = data?.data ?? {};
  const all: any[] = [...(d.flagshipEvents ?? []), ...(d.communityEvents ?? [])];
  if (!Array.isArray(d.flagshipEvents)) throw new Error("Hack2skill listing changed shape");
  const now = new Date();
  const items = all
    .filter((e) => e?.status === "APPROVED" && e.title && !NOT_A_HACKATHON.test(e.title))
    .map((e) => normalizeHack2skill(e, now));
  return { items, warnings: [] };
}
