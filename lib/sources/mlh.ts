import * as cheerio from "cheerio";
import type { Hackathon, Mode, SourceResult } from "../types";
import { MONTHS, clean, getText } from "../util";

/** MLH seasons run Aug → Jul, so the season named "2027" covers Aug 2026 – Jul 2027. */
function currentSeason(now = new Date()): number {
  return now.getUTCMonth() >= 7 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
}

const DATE_RE = /^([A-Z]{3})\s+(\d{1,2})(?:\s*-\s*(?:([A-Z]{3})\s+)?(\d{1,2}))?$/i;
const MODE_BADGES: Record<string, Mode> = {
  "in-person": "in-person",
  digital: "online",
  online: "online",
  virtual: "online",
  hybrid: "hybrid",
};

/** "DEC 04 - 06" / "JAN 30 - FEB 01" / "MAR 3" with a known year for the start month. */
export function parseMlhDate(text: string, year: number): { start?: string; end?: string } {
  const m = text.trim().match(DATE_RE);
  if (!m) return {};
  const sm = MONTHS[m[1].toLowerCase()];
  const em = m[3] ? MONTHS[m[3].toLowerCase()] : sm;
  if (sm === undefined || em === undefined) return {};
  const endYear = em < sm ? year + 1 : year;
  const start = new Date(Date.UTC(year, sm, Number(m[2])));
  const end = new Date(Date.UTC(endYear, em, Number(m[4] ?? m[2]), 23, 59));
  return { start: start.toISOString(), end: end.toISOString() };
}

function leafTexts($: cheerio.CheerioAPI, el: any): string[] {
  const out: string[] = [];
  $(el)
    .find("*")
    .each((_, node) => {
      if ($(node).children().length === 0) {
        const t = clean($(node).text());
        if (t) out.push(t);
      }
    });
  return out;
}

export function parseMlhHtml(html: string, now = new Date()): Hackathon[] {
  const $ = cheerio.load(html);
  const results: Hackathon[] = [];
  const seen = new Set<string>();

  $('a[href*="utm_source=mlh"]').each((_, a) => {
    const href = $(a).attr("href");
    if (!href) return;
    const title = clean($(a).find("h1,h2,h3,h4,h5").first().text());
    if (!title || seen.has(href)) return;

    const texts = leafTexts($, a).filter((t) => t !== title && !t.endsWith(" background"));
    const dateIdx = texts.findIndex((t) => DATE_RE.test(t));
    if (dateIdx === -1) return;
    seen.add(href);

    // Year: nearest ancestor that has a direct <h3> year heading.
    let year: number | undefined;
    $(a)
      .parents()
      .each((_, p) => {
        if (year) return;
        const h = $(p).children("h2,h3").filter((_, x) => /^\d{4}$/.test($(x).text().trim()));
        if (h.length) year = Number(h.first().text().trim());
      });
    if (!year) {
      const sm = MONTHS[texts[dateIdx].slice(0, 3).toLowerCase()] ?? 0;
      year = sm >= 7 ? currentSeason(now) - 1 : currentSeason(now);
    }

    const { start, end } = parseMlhDate(texts[dateIdx], year);
    const rest = texts.slice(dateIdx + 1);
    let mode: Mode = "in-person";
    const tags: string[] = [];
    let location: string | undefined;
    for (const t of rest) {
      const key = t.toLowerCase();
      if (MODE_BADGES[key]) mode = MODE_BADGES[key];
      else if (!location && t.includes(",")) location = t;
      else if (t.length <= 24 && !/^[A-Z]$/.test(t)) tags.push(t === "High school" ? "High school" : t);
    }
    const country = location?.split(",").pop()?.trim();

    const imgs = $(a).find("img");
    const logo = imgs.filter((_, i) => $(i).attr("alt") === title).first().attr("src");

    results.push({
      id: `mlh-${title.toLowerCase().replace(/\W+/g, "-")}-${year}`,
      source: "mlh",
      title,
      url: href,
      organizer: "MLH member event",
      image: logo || imgs.first().attr("src") || undefined,
      mode,
      location: mode === "online" ? "Online" : location,
      country: mode === "online" ? undefined : country,
      startDate: start,
      endDate: end,
      deadline: start,
      allDay: true,
      // MLH lists no registration deadline; the event start is used as the deadline and finalize() drops it once it starts.
      status: "upcoming",
      themes: tags.filter((t) => t === "Hardware"),
      tags: tags.filter((t) => t !== "Hardware"),
    });
  });
  return results;
}

export async function fetchMlh(): Promise<SourceResult> {
  const season = currentSeason();
  const urls = [`https://www.mlh.com/seasons/${season}/events`];
  // Near the season boundary also look at next season's list.
  if (new Date().getUTCMonth() >= 4 && new Date().getUTCMonth() <= 7) urls.push(`https://www.mlh.com/seasons/${season + 1}/events`);
  const pages = await Promise.all(urls.map((u) => getText(u).catch(() => "")));
  if (!pages.some(Boolean)) throw new Error("MLH page unavailable");
  const items = pages.flatMap((html) => parseMlhHtml(html));
  const warnings: string[] = [];
  if (pages.some((p) => !p)) warnings.push(`${pages.filter((p) => !p).length} of ${pages.length} season pages didn’t load`);
  // The page loaded but nothing parsed: the HTML layout probably changed.
  if (!items.length) warnings.push("the events page loaded but no events could be read from it");
  return { items, warnings };
}
