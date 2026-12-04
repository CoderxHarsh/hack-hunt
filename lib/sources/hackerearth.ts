import type { Hackathon, SourceResult } from "../types";
import { clean, getJSON } from "../util";

const URL = "https://www.hackerearth.com/chrome-extension/events/";

function iso(s?: string): string | undefined {
  if (!s) return undefined;
  const d = new Date(s.replace(" ", "T"));
  return isNaN(+d) ? undefined : d.toISOString();
}

export function normalizeHackerEarth(h: any): Hackathon {
  const end = iso(h.end_utc_tz);
  return {
    id: `hackerearth-${h.url}`,
    source: "hackerearth",
    title: clean(h.title) ?? "Untitled",
    url: h.url,
    organizer: "HackerEarth",
    image: h.thumbnail || h.cover_image || undefined,
    mode: "online",
    location: "Online",
    startDate: iso(h.start_utc_tz),
    endDate: end,
    deadline: end,
    status: h.status === "ONGOING" ? "open" : "upcoming",
    themes: [],
    tags: h.college ? ["College only"] : [],
  };
}

export async function fetchHackerEarth(): Promise<SourceResult> {
  const data = await getJSON(URL);
  const items = (data.response ?? [])
    .filter((h: any) => String(h.url).includes("/hackathon/"))
    .map((h: any) => normalizeHackerEarth(h));
  return { items, warnings: [] };
}
