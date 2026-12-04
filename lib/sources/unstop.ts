import type { Hackathon, Mode } from "../types";
import { clean, getJSON, pool, toUSD } from "../util";

const BASE = "https://unstop.com/api/public/opportunity/search-result?opportunity=hackathons&oppstatus=open&per_page=30";
const MAX_PAGES = 12;

function formatINR(n: number): string {
  return "₹" + n.toLocaleString("en-IN");
}

export function normalizeUnstop(h: any): Hackathon {
  const region: string = h.region ?? "";
  const mode: Mode = region === "online" ? "online" : region === "hybrid" ? "hybrid" : "in-person";
  const addr = h.address_with_country_logo ?? {};
  const country = clean(addr.country?.name);
  const place = [clean(addr.city), clean(addr.state), country].filter(Boolean).join(", ");
  const prizes: any[] = h.prizes ?? [];
  const cashINR = prizes
    .filter((p) => (p.currencyCode ?? "INR") === "INR" && typeof p.cash === "number")
    .reduce((sum, p) => sum + p.cash, 0);
  const cashUSDOther = prizes
    .filter((p) => p.currencyCode && p.currencyCode !== "INR" && typeof p.cash === "number")
    .reduce((sum, p) => sum + (toUSD(p.cash, p.currencyCode) ?? 0), 0);
  const prizeUSD = (toUSD(cashINR, "INR") ?? 0) + cashUSDOther;
  const reg = h.regnRequirements ?? {};
  const tags: string[] = [];
  for (const f of h.filters ?? []) {
    if (f.type === "eligible" && f.name && f.name !== "All") tags.push(f.name);
  }
  return {
    id: `unstop-${h.id}`,
    source: "unstop",
    title: clean(h.title) ?? "Untitled",
    url: h.seo_url || `https://unstop.com/${h.public_url}`,
    organizer: clean(h.organisation?.name),
    image: h.logoUrl2 || h.organisation?.logoUrl2 || undefined,
    mode,
    location: mode === "online" ? "Online" : place || undefined,
    country: mode === "online" ? undefined : country,
    endDate: h.end_date ?? undefined,
    deadline: reg.end_regn_dt ?? h.end_date ?? undefined,
    status: h.regn_open ? "open" : "upcoming",
    prizeText: cashINR > 0 ? formatINR(cashINR) : prizeUSD > 0 ? `$${prizeUSD.toLocaleString()}` : undefined,
    prizeUSD: prizeUSD || undefined,
    prizeCurrency: cashINR > 0 ? "INR" : prizeUSD > 0 ? "USD" : undefined,
    themes: (h.workfunction ?? []).map((w: any) => w.name).filter(Boolean),
    tags,
    teamMin: reg.min_team_size ?? undefined,
    teamMax: reg.max_team_size ?? undefined,
    participants: h.registerCount ?? undefined,
    soloAllowed: typeof reg.min_team_size === "number" ? reg.min_team_size <= 1 : undefined,
    freeEntry: typeof h.isPaid === "boolean" ? !h.isPaid : undefined,
    // A prize list without any cash in it means "no cash prize"; no list at all means we don't know.
    hasCashPrize: prizes.length ? prizeUSD > 0 : undefined,
  };
}

export async function fetchUnstop(): Promise<Hackathon[]> {
  const first = await getJSON(`${BASE}&page=1`);
  const pages = Math.min(MAX_PAGES, first.data?.last_page ?? 1);
  const rest = await pool(
    Array.from({ length: Math.max(0, pages - 1) }, (_, i) => i + 2),
    4,
    (p) => getJSON(`${BASE}&page=${p}`).catch(() => ({ data: { data: [] } })),
  );
  return [first, ...rest].flatMap((r: any) => r.data?.data ?? []).map(normalizeUnstop);
}
