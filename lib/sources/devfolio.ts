import type { Hackathon, Mode, SourceResult } from "../types";
import { clean, fetchPaged, getJSON } from "../util";

const BASE = "https://api.devfolio.co/api/hackathons?filter=application_open";
const MAX_PAGES = 10;

export function normalizeDevfolio(h: any): Hackathon {
  const s = h.hackathon_setting ?? {};
  const mode: Mode = s.is_hybrid ? "hybrid" : h.is_online ? "online" : "in-person";
  const place = [h.city, h.state, h.country].map(clean).filter(Boolean).join(", ");
  const themes: string[] = (h.themes ?? [])
    .map((t: any) => t.name)
    .filter((n: string) => n && n !== "No Restrictions");
  return {
    id: `devfolio-${h.uuid}`,
    source: "devfolio",
    title: clean(h.name) ?? h.slug,
    url: s.external_apply_url || `https://${s.subdomain || h.slug}.devfolio.co/`,
    organizer: clean(h.hackathon_brand?.name),
    tagline: clean(h.tagline),
    image: h.cover_img || s.logo || undefined,
    mode,
    location: mode === "online" ? "Online" : place || clean(h.location),
    country: clean(h.country),
    startDate: h.starts_at ?? undefined,
    endDate: h.ends_at ?? undefined,
    deadline: s.reg_ends_at ?? h.starts_at ?? undefined,
    status: "open",
    themes,
    tags: [],
    teamMin: h.team_min ?? undefined,
    teamMax: h.team_size ?? undefined,
    participants: h.participants_count ?? undefined,
    inviteOnly: !!h.private,
    soloAllowed: typeof h.team_min === "number" ? h.team_min <= 1 : undefined,
    freeEntry: typeof s.paid === "boolean" ? !s.paid : undefined,
  };
}

export async function fetchDevfolio(): Promise<SourceResult> {
  const first = await getJSON(`${BASE}&page=1`);
  const { responses, warnings } = await fetchPaged({
    first,
    totalPages: first.pages ?? 1,
    max: MAX_PAGES,
    concurrency: 4,
    get: (p) => getJSON(`${BASE}&page=${p}`),
  });
  const items = responses
    .flatMap((r: any) => r.result ?? [])
    .filter((h: any) => !h.private && (h.type ?? "HACKATHON") === "HACKATHON")
    .map((h: any) => normalizeDevfolio(h));
  return { items, warnings };
}
