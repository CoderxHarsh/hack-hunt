import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FeedResponse } from "./types";
import { SOURCE_NAMES, sourcesOf } from "./types";
import { finalize } from "./aggregate";
import { normalizeDevpost } from "./sources/devpost";
import { normalizeDevfolio } from "./sources/devfolio";
import { normalizeUnstop } from "./sources/unstop";
import { normalizeHackerEarth } from "./sources/hackerearth";
import { parseMlhHtml } from "./sources/mlh";
import { normalizeHack2skill } from "./sources/hack2skill";
import { attachPrograms, programEvents, programViews } from "./programs";
import { PROGRAMS_CHECKED_AT, loadPrograms } from "./programs-data";

/** Offline data for local UI work: run with HACKHUNT_MOCK=1 npm run dev */
export function mockFeed(): FeedResponse {
  const fx = (f: string) => readFileSync(join(process.cwd(), "tests/fixtures", f), "utf8");
  const all = [
    ...JSON.parse(fx("devpost.json")).hackathons.map((h: any) => normalizeDevpost(h)),
    ...JSON.parse(fx("devfolio.json")).result.map(normalizeDevfolio),
    ...JSON.parse(fx("unstop.json")).data.data.map(normalizeUnstop),
    ...JSON.parse(fx("hackerearth.json")).response.map(normalizeHackerEarth),
    ...parseMlhHtml(fx("mlh.html")),
    ...(() => {
      const d = JSON.parse(fx("hack2skill.json")).data;
      return [...d.flagshipEvents, ...d.communityEvents].map((e: any) => normalizeHack2skill(e));
    })(),
  ];
  const programs = loadPrograms();
  const hackathons = attachPrograms(finalize([...all, ...programEvents(programs)]), programs);
  return {
    updatedAt: new Date().toISOString(),
    hackathons,
    sources: (["devpost", "mlh", "devfolio", "unstop", "hackerearth", "hack2skill", "company"] as const).map((id) => ({
      id, name: SOURCE_NAMES[id], ok: true, count: hackathons.filter((h) => sourcesOf(h).includes(id)).length,
    })),
    programs: programViews(programs, hackathons),
    programsCheckedAt: PROGRAMS_CHECKED_AT,
  };
}
