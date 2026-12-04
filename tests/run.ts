import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { normalizeDevpost, parseDevpostDates, parseDevpostPrize, parseTimeLeft } from "../lib/sources/devpost";
import { inferCountry, normalizeCountry } from "../lib/geo";
import { normalizeDevfolio } from "../lib/sources/devfolio";
import { normalizeUnstop } from "../lib/sources/unstop";
import { normalizeHackerEarth } from "../lib/sources/hackerearth";
import { parseMlhHtml, parseMlhDate } from "../lib/sources/mlh";
import { normalizeHack2skill } from "../lib/sources/hack2skill";
import { eventKey, finalize } from "../lib/aggregate";
import { hasMark, idsOf, isDegraded, sourcesOf } from "../lib/types";
import { fetchPaged } from "../lib/util";
import { eventsJsonLd } from "../lib/seo";
import { groupIN } from "../lib/format";
import { attachPrograms, nextOpening, programAsHackathon, programEvents, programMatches, programViews } from "../lib/programs";
import { loadPrograms } from "../lib/programs-data";
import {
  EMPTY, countByStage, findItem, mergeStates, migrateLegacy, nextStage, parseState, refreshFromFeed, setNotes,
  setStage, timeline, track, untrack,
} from "../lib/tracker";
import { isClosed } from "../lib/status";
import { calendarUrl, countdown, dateRange, fullDateTime, inrShort, listJoin, prizeView, shortDate, teamLabel } from "../lib/format";
import { DEFAULT_FILTERS, applyFilters, filtersFromQuery, filtersToQuery, type Filters, type SortKey } from "../lib/filters";
import type { Hackathon, Mode } from "../lib/types";

const fx = (f: string) => readFileSync(join(__dirname, "fixtures", f), "utf8");
/** Fixed fetch time so "about 9 hours left" in the fixture always means 18:00 UTC. */
const FETCHED = new Date("2026-12-04T09:00:00Z");
const devpost = () => JSON.parse(fx("devpost.json")).hackathons.map((h: any) => normalizeDevpost(h, FETCHED));
let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log("  ok  ", name);
  } catch (e) {
    console.error("  FAIL", name, "\n", e);
    process.exitCode = 1;
  }
}

test("devpost date ranges", () => {
  assert.deepEqual(parseDevpostDates("Oct 30 - Dec 04, 2026").start, "2026-10-30T00:00:00.000Z");
  assert.equal(parseDevpostDates("Oct 30 - Dec 04, 2026").end, "2026-12-04T23:59:00.000Z");
  assert.equal(parseDevpostDates("Dec 05 - 06, 2026").end, "2026-12-06T23:59:00.000Z");
  assert.equal(parseDevpostDates("Nov 11, 2026 - Jan 11, 2027").start, "2026-11-11T00:00:00.000Z");
  assert.equal(parseDevpostDates("Dec 20 - Jan 05, 2027").start, "2026-12-20T00:00:00.000Z");
  assert.equal(parseDevpostDates("Dec 05, 2026").end, "2026-12-05T23:59:00.000Z");
});

test("devpost normalize", () => {
  const items = devpost();
  const [kiro, , devweek, sussex, stan] = items;
  assert.equal(kiro.mode, "online");
  assert.equal(kiro.prizeText, "$100,000");
  assert.equal(kiro.prizeUSD, 100000);
  assert.equal(kiro.beginnerFriendly, true);
  assert.equal(kiro.hasCashPrize, true);
  // "about 9 hours left" beats the 23:59 UTC guess from the date range.
  assert.equal(kiro.deadline, "2026-12-04T18:00:00.000Z");
  assert.equal(kiro.deadlineApprox, true);
  assert.ok(kiro.image!.startsWith("https://"));
  assert.equal(devweek.mode, "hybrid");
  assert.equal(devweek.status, "upcoming");
  assert.equal(sussex.mode, "in-person");
  assert.equal(sussex.prizeUSD, undefined);
  assert.equal(sussex.hasCashPrize, false); // "£0"
  assert.equal(devweek.beginnerFriendly, undefined); // untagged = unknown, not "no"
  assert.equal(sussex.image, undefined);
  assert.equal(stan.prizeUSD, Math.round(23000 * 0.72));
  assert.equal(stan.inviteOnly, true);
});

test("devfolio normalize", () => {
  const items = JSON.parse(fx("devfolio.json")).result.map(normalizeDevfolio);
  assert.equal(items[0].mode, "in-person");
  assert.equal(items[0].location, "Ernakulam, Keralam, India");
  assert.equal(items[0].url, "https://hft2026.devfolio.co/");
  assert.equal(items[0].deadline, "2026-12-05T18:29:00.000Z");
  assert.deepEqual(items[0].themes, []);
  assert.equal(items[1].mode, "online");
  assert.equal(items[0].soloAllowed, false); // team_min 2
  assert.equal(items[0].freeEntry, true);
  assert.equal(items[1].soloAllowed, true);
  assert.equal(items[2].freeEntry, false);
  assert.equal(items[2].hasCashPrize, undefined); // Devfolio listing has no prize data
  assert.equal(items[2].country, "Thailand");
});

test("unstop normalize", () => {
  const items = JSON.parse(fx("unstop.json")).data.data.map(normalizeUnstop);
  assert.equal(items[0].mode, "in-person");
  assert.equal(items[0].prizeText, "₹1,00,000");
  assert.equal(items[0].location, "Dehradun, Uttarakhand, India");
  assert.equal(items[1].mode, "online");
  assert.equal(items[1].prizeText, undefined);
  assert.ok(items[1].tags.includes("Undergraduate"));
  assert.equal(items[1].teamMax, 1);
  assert.equal(items[0].soloAllowed, false);
  assert.equal(items[0].freeEntry, true);
  assert.equal(items[0].hasCashPrize, true);
  assert.equal(items[1].soloAllowed, true);
  assert.equal(items[1].hasCashPrize, false); // prize list with no cash in it
});

test("hackerearth normalize", () => {
  const [h] = JSON.parse(fx("hackerearth.json")).response.map(normalizeHackerEarth);
  assert.equal(h.status, "open");
  assert.equal(h.endDate, "2027-01-17T17:30:00.000Z");
});

test("hack2skill normalize", () => {
  const d = JSON.parse(fx("hack2skill.json")).data;
  const now = new Date("2026-12-04T10:00:00Z");
  const all = [...d.flagshipEvents, ...d.communityEvents].map((e: any) => normalizeHack2skill(e, now));
  const inno = all.find((h) => h.title === "Innodata AI Hackathon")!;
  assert.equal(inno.mode, "hybrid");
  assert.equal(inno.deadline, "2026-12-06T10:36:00.000Z");
  assert.equal(inno.status, "open");
  assert.equal(inno.teamMax, 4);
  assert.equal(inno.soloAllowed, true);
  assert.equal(inno.freeEntry, true);
  assert.equal(inno.participants, undefined); // Hack2skill hides this count, so do we
  assert.equal(inno.url, "https://hack2skill.com/event/innodata"); // tracking parameters stripped
  assert.ok(!all.some((h) => h.url.includes("utm_")));
  // Most of the listing is past events: finalize drops them.
  assert.ok(finalize(all, now).length < all.length);
});

test("mlh dates", () => {
  assert.equal(parseMlhDate("DEC 04 - 06", 2026).start, "2026-12-04T00:00:00.000Z");
  assert.equal(parseMlhDate("DEC 30 - JAN 01", 2026).end, "2027-01-01T23:59:00.000Z");
  assert.equal(parseMlhDate("MAR 3", 2027).end, "2027-03-03T23:59:00.000Z");
});

test("mlh html", () => {
  const items = parseMlhHtml(fx("mlh.html"), new Date("2026-12-04T10:00:00Z"));
  assert.equal(items.length, 3);
  const [cats, tech, data] = items;
  assert.equal(cats.title, "Hack Cats");
  assert.equal(cats.startDate, "2026-12-04T00:00:00.000Z");
  assert.equal(cats.status, "upcoming");
  // Hack Cats started at 00:00 UTC that day, so it is no longer joinable.
  assert.ok(!finalize(items, new Date("2026-12-04T10:00:00Z")).some((h) => h.title === "Hack Cats"));
  assert.equal(cats.country, "US");
  assert.equal(cats.image, "https://mlh.com/logo1.png");
  assert.equal(tech.startDate, "2027-01-15T00:00:00.000Z");
  assert.deepEqual(tech.themes, ["Hardware"]);
  assert.equal(tech.location, "Rajpura, Punjab, IN");
  assert.equal(data.mode, "online");
  assert.equal(data.endDate, "2027-02-01T23:59:00.000Z");
  assert.ok(data.tags.includes("Diversity"));
});

test("finalize drops ended, dedupes, sorts by deadline", () => {
  const now = new Date("2026-12-04T10:00:00Z");
  const dp = devpost();
  const dupe = { ...dp[1], id: "x", source: "unstop" as const, prizeUSD: undefined, image: undefined };
  const out = finalize([...dp, dupe], now);
  assert.equal(out.filter((h) => h.title === "Open Agentic Web Challenge").length, 1);
  assert.equal(out.find((h) => h.title === "Open Agentic Web Challenge")!.source, "devpost");
  const old = { ...dp[0], id: "old", title: "Old one", endDate: "2026-11-01T00:00:00Z", deadline: "2026-11-01T00:00:00Z" };
  assert.ok(!finalize([old], now).length);
  for (let i = 1; i < out.length; i++) assert.ok(+new Date(out[i - 1].deadline!) <= +new Date(out[i].deadline!));
});

test("cross-listed event becomes one row with apply options", () => {
  const now = new Date("2026-12-04T10:00:00Z");
  const dp = devpost();
  const base = dp[1];
  const onUnstop = { ...base, id: "unstop-1", source: "unstop" as const, url: "https://unstop.com/x", prizeUSD: undefined, image: undefined, teamMin: 1, teamMax: 4, themes: ["Web3"] };
  const out = finalize([base, onUnstop], now);
  assert.equal(out.length, 1);
  const [m] = out;
  assert.equal(m.source, "devpost"); // has the prize, so it is the main listing
  assert.deepEqual(m.alternates, [{ id: "unstop-1", source: "unstop", url: "https://unstop.com/x" }]);
  assert.equal(m.teamMax, 4); // gap filled from the other listing
  assert.ok(m.themes.includes("Web3"));
  assert.deepEqual(sourcesOf(m), ["devpost", "unstop"]);
  // A mark saved on either listing's id still shows, so marks survive the main listing switching.
  assert.ok(hasMark(new Set(["unstop-1"]), m));
  assert.deepEqual(idsOf(m), [base.id, "unstop-1"]);
  // Platform filter matches alternates too.
  assert.equal(applyFilters(out, { ...DEFAULT_FILTERS, sources: ["unstop"] }, +now).sure.length, 1);
});

test("same name, far-apart dates: kept as two events", () => {
  const now = new Date("2026-12-04T10:00:00Z");
  const [df] = JSON.parse(fx("devfolio.json")).result.map(normalizeDevfolio);
  const a = { ...df, title: "Hack 2027", startDate: "2027-01-10T00:00:00Z", endDate: "2027-01-11T00:00:00Z", deadline: "2027-01-05T00:00:00Z" };
  const b = { ...a, id: "unstop-9", source: "unstop" as const, startDate: undefined, endDate: "2027-06-20T00:00:00Z", deadline: "2027-06-01T00:00:00Z" };
  assert.equal(finalize([a, b], now).length, 2);
});

test("year suffix and case do not stop a match", () => {
  assert.equal(eventKey("HoyaHacks 2027"), eventKey("hoyahacks"));
  assert.equal(eventKey("GOA BUILDATHON 27"), eventKey("Goa Buildathon 27"));
  assert.equal(eventKey("2027"), "2027");
});

test("registration closed but event not over: dropped, not shown as live", () => {
  const now = new Date("2026-12-04T10:00:00Z");
  const [df] = JSON.parse(fx("devfolio.json")).result.map(normalizeDevfolio);
  const closed = { ...df, deadline: "2026-12-03T18:29:00.000Z", startDate: "2026-12-10T00:00:00Z", endDate: "2026-12-12T00:00:00Z" };
  assert.equal(finalize([closed], now).length, 0);
  assert.ok(isClosed(closed, +now));
  assert.equal(countdown(closed, +now).big, "Closed");
  const open = { ...closed, deadline: "2026-12-04T12:00:00.000Z" };
  assert.equal(finalize([open], now).length, 1);
  assert.equal(countdown(open, +now).big, "2h");
});

test("client filter drops events that closed after the feed was cached", () => {
  const [df] = JSON.parse(fx("devfolio.json")).result.map(normalizeDevfolio);
  const h = { ...df, deadline: "2026-12-04T12:00:00.000Z", endDate: undefined };
  assert.equal(applyFilters([h], DEFAULT_FILTERS, +new Date("2026-12-04T11:00:00Z")).sure.length, 1);
  assert.equal(applyFilters([h], DEFAULT_FILTERS, +new Date("2026-12-04T12:30:00Z")).sure.length, 0);
});

test("old share links with removed status values still work", () => {
  const f = filtersFromQuery("statuses=ongoing,open&modes=online,moon");
  assert.deepEqual(f.statuses, ["open"]);
  assert.deepEqual(f.modes, ["online"]);
});

test("devpost prize: first amount only, currency, unknown currency", () => {
  assert.deepEqual(parseDevpostPrize("$<span data-currency-value>10,000</span>"), { text: "$10,000", amount: 10000, currency: "USD", usd: 10000 });
  assert.equal(parseDevpostPrize("$CAD <span>23,000</span>").currency, "CAD");
  assert.equal(parseDevpostPrize("$5,000 + 2 x $1000").amount, 5000);
  assert.equal(parseDevpostPrize("₹<span>50,000</span>").usd, Math.round(50000 / 84));
  assert.equal(parseDevpostPrize("$5k").amount, 5000);
  const won = parseDevpostPrize("₩<span>1,000,000</span>");
  assert.equal(won.amount, 1000000);
  assert.equal(won.usd, undefined); // no rate → no fake $1M at the top of "biggest prize"
});

test("devpost time left", () => {
  const now = new Date("2026-12-04T09:00:00Z");
  assert.equal(parseTimeLeft("about 9 hours left", now), +now + 9 * 3600000);
  assert.equal(parseTimeLeft("about 1 hour left", now), +now + 3600000);
  assert.equal(parseTimeLeft("less than a minute left", now), +now + 60000);
  assert.equal(parseTimeLeft("18 days left", now), undefined);
  assert.equal(parseTimeLeft(undefined, now), undefined);
});

test("country: codes, aliases, inference from free text", () => {
  assert.equal(normalizeCountry("IN"), "India");
  assert.equal(normalizeCountry("usa"), "United States");
  assert.equal(normalizeCountry("Thailand"), "Thailand");
  assert.equal(inferCountry("Mumbai"), "India");
  assert.equal(inferCountry("Delhi NCR"), "India");
  assert.equal(inferCountry("Rainbow Towers, Harare"), "Zimbabwe");
  assert.equal(inferCountry("Stan HQ - Toronto"), "Canada");
  assert.equal(inferCountry("Brighton"), "United Kingdom");
  assert.equal(inferCountry("Santa Clara Convention Center + Online"), "United States");
  assert.equal(inferCountry("London, Ontario"), "Canada"); // region beats city
  assert.equal(inferCountry("Lahore, Punjab, Pakistan"), "Pakistan"); // country beats region
  assert.equal(inferCountry("Indianapolis, Indiana"), "United States"); // "Indiana" is not India
  assert.equal(inferCountry("Amy Gutman Hall"), undefined);
});

test("finalize fills countries for Devpost and MLH", () => {
  const now = new Date("2026-12-04T10:00:00Z");
  const out = finalize([...devpost(), ...parseMlhHtml(fx("mlh.html"), now)], now);
  assert.equal(out.find((h) => h.title === "HackSussex GameJam 2026")!.country, "United Kingdom");
  assert.equal(out.find((h) => h.title === "Hack AI x Stan")!.country, "Canada");
  assert.equal(out.find((h) => h.title === "DeveloperWeek 2027 Hackathon")!.country, "United States");
  assert.equal(out.find((h) => h.title === "Kiroween 2026")!.country, undefined); // online
});

test("unknown is shown as 'might match', no is dropped", () => {
  const now = +new Date("2026-12-04T10:00:00Z");
  const [df] = JSON.parse(fx("devfolio.json")).result.map(normalizeDevfolio);
  const base = { ...df, deadline: "2026-12-20T00:00:00Z", inviteOnly: false };
  const yes = { ...base, id: "yes", soloAllowed: true };
  const no = { ...base, id: "no", soloAllowed: false };
  const dunno = { ...base, id: "dunno", soloAllowed: undefined };
  const r = applyFilters([no, dunno, yes], { ...DEFAULT_FILTERS, soloOnly: true }, now);
  assert.deepEqual(r.sure.map((h) => h.id), ["yes"]);
  assert.deepEqual(r.unsure.map((u) => [u.h.id, u.unknown]), [["dunno", ["solo entry"]]]);
  // Country filter: online never matches, unknown country goes to "might".
  const inPerson = { ...base, id: "ip", mode: "in-person" as const, country: undefined };
  const online = { ...base, id: "on", mode: "online" as const, country: undefined };
  const india = { ...base, id: "in", mode: "in-person" as const, country: "India" };
  const c = applyFilters([inPerson, online, india], { ...DEFAULT_FILTERS, country: "India" }, now);
  assert.deepEqual(c.sure.map((h) => h.id), ["in"]);
  assert.deepEqual(c.unsure.map((u) => u.h.id), ["ip"]);
});

test("prizes shown in rupees, original kept", () => {
  assert.equal(inrShort(50000), "₹50,000");
  assert.equal(inrShort(840000), "₹8.4 lakh");
  assert.equal(inrShort(8400000), "₹84 lakh");
  assert.equal(inrShort(12000000), "₹1.2 crore");
  const [kiro, , , sussex, stan] = devpost();
  assert.deepEqual(prizeView(kiro), { main: "≈ ₹84 lakh", original: "$100,000" });
  assert.equal(prizeView(stan)!.original, "$CAD 23,000");
  assert.equal(prizeView(sussex), undefined); // £0
  const [u] = JSON.parse(fx("unstop.json")).data.data.map(normalizeUnstop);
  assert.deepEqual(prizeView(u), { main: "₹1,00,000" }); // already rupees, no "≈"
});

test("dates in IST", () => {
  // 20:00 UTC on 31 Dec is already 1 Jan in India.
  assert.equal(fullDateTime("2026-12-31T20:00:00Z"), "1 Jan 2027, 1:30 am IST");
  assert.equal(shortDate("2026-12-31T20:00:00Z"), "1 Jan");
  // Calendar-only dates stay on their day.
  assert.equal(shortDate("2026-12-31T00:00:00Z", true), "31 Dec");
  const h = { startDate: "2026-12-30T10:00:00Z", endDate: "2026-12-31T20:00:00Z" } as any;
  assert.equal(dateRange(h), "30 Dec – 1 Jan 2027");
});

async function testAsync(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed++;
    console.log("  ok  ", name);
  } catch (e) {
    console.error("  FAIL", name, "\n", e);
    process.exitCode = 1;
  }
}

test("degraded feeds and footer wording", () => {
  const ok = { id: "devpost" as const, name: "Devpost", ok: true, count: 1 };
  assert.equal(isDegraded({ updatedAt: "", hackathons: [], sources: [ok] }), false);
  assert.equal(isDegraded({ updatedAt: "", hackathons: [], sources: [ok, { ...ok, warnings: ["1 of 9 pages didn’t load"] }] }), true);
  assert.equal(isDegraded({ updatedAt: "", hackathons: [], sources: [{ ...ok, ok: false }] }), true);
  assert.equal(listJoin(["MLH"]), "MLH");
  assert.equal(listJoin(["MLH", "Unstop"]), "MLH and Unstop");
  assert.equal(listJoin(["MLH", "Unstop", "Devpost"]), "MLH, Unstop and Devpost");
});

const sample = () => {
  const [df] = JSON.parse(fx("devfolio.json")).result.map(normalizeDevfolio);
  return { ...df, inviteOnly: false, themes: [], tags: [] } as Hackathon;
};
const NOW = +new Date("2026-12-04T10:00:00Z");

test("filters survive a round trip through the URL", () => {
  const f = { ...DEFAULT_FILTERS, q: "ai web3", modes: ["online", "hybrid"] as Mode[], country: "India", within: 7,
    cashOnly: true, hideInvite: false, sort: "prize" as const };
  assert.deepEqual(filtersFromQuery(filtersToQuery(f)), f);
  assert.equal(filtersToQuery(DEFAULT_FILTERS), ""); // defaults keep the URL clean
  assert.equal(filtersFromQuery("sort=bogus&tab=bogus&within=abc").sort, "deadline");
});

test("search, invite-only, theme, mode", () => {
  const a = { ...sample(), id: "a", title: "Kerala AI Sprint", themes: ["AI"], mode: "online" as const };
  const b = { ...sample(), id: "b", title: "Web3 Jam", inviteOnly: true, mode: "in-person" as const };
  const ids = (f: Partial<Filters>) => applyFilters([a, b], { ...DEFAULT_FILTERS, ...f }, NOW).sure.map((h) => h.id);
  assert.deepEqual(ids({}), ["a"]); // invite-only hidden by default
  assert.deepEqual(ids({ hideInvite: false }).sort(), ["a", "b"]);
  assert.deepEqual(ids({ q: "kerala sprint" }), ["a"]); // every word must match
  assert.deepEqual(ids({ q: "kerala jam" }), []);
  assert.deepEqual(ids({ theme: "AI" }), ["a"]);
  assert.deepEqual(ids({ modes: ["in-person"], hideInvite: false }), ["b"]);
});

test("sort orders", () => {
  const mk = (id: string, deadline: string, prizeUSD?: number, participants?: number) =>
    ({ ...sample(), id, deadline, prizeUSD, participants, startDate: undefined });
  const list = [mk("late", "2026-12-30T00:00:00Z", 100, 5), mk("soon", "2026-12-06T00:00:00Z", 5000, 50), mk("mid", "2026-12-15T00:00:00Z", undefined, 500)];
  const order = (sort: SortKey) => applyFilters(list, { ...DEFAULT_FILTERS, sort }, NOW).sure.map((h) => h.id);
  assert.deepEqual(order("deadline"), ["soon", "mid", "late"]);
  assert.deepEqual(order("prize"), ["soon", "late", "mid"]);
  assert.deepEqual(order("popular"), ["mid", "soon", "late"]);
  assert.deepEqual(order("start"), ["soon", "mid", "late"]); // falls back to deadline when start is unknown
});

test("countdown colours and labels", () => {
  const at = (ms: number, extra: Partial<Hackathon> = {}) => countdown({ ...sample(), deadline: new Date(NOW + ms).toISOString(), ...extra }, NOW);
  const H = 3600000, D = 24 * H;
  assert.deepEqual(at(5 * H), { big: "5h", unit: "to apply", tone: "urgent" });
  assert.deepEqual(at(3 * D), { big: "3d", unit: "to apply", tone: "urgent" });
  assert.equal(at(6 * D).tone, "soon");
  assert.equal(at(20 * D).tone, "calm");
  assert.equal(at(90 * D).big, "4 Mar"); // far away: show the date
  assert.equal(at(2 * D, { source: "mlh" }).unit, "until it starts");
  assert.equal(at(2 * D, { deadlineApprox: true }).unit, "to apply (approx.)");
  assert.equal(countdown({ ...sample(), deadline: undefined }, NOW).big, "—");
});

test("team label and calendar link", () => {
  const t = (teamMin?: number, teamMax?: number) => teamLabel({ ...sample(), teamMin, teamMax });
  assert.equal(t(1, 1), "Solo");
  assert.equal(t(1, 4), "Team 1–4");
  assert.equal(t(undefined, 4), "Team of 4");
  assert.equal(t(undefined, undefined), undefined);
  const url = new URL(calendarUrl({ ...sample(), title: "X", deadline: "2026-12-05T18:29:00.000Z", url: "https://x.dev" })!);
  assert.equal(url.searchParams.get("dates"), "20261205T172900Z/20261205T182900Z");
  assert.equal(url.searchParams.get("text"), "Deadline: X");
});

test("tracker: track, move through stages, notes, remove", () => {
  const h = { ...sample(), id: "devfolio-1", alternates: [{ id: "unstop-1", source: "unstop" as const, url: "https://u.co" }] };
  const t0 = new Date("2026-12-04T10:00:00Z"), t1 = new Date("2026-12-05T10:00:00Z");
  let s = track(EMPTY, h, "saved", t0);
  const it = s.items["devfolio-1"];
  assert.deepEqual(it.ids, ["devfolio-1", "unstop-1"]);
  assert.equal(it.snapshot.title, h.title);
  // Found again under the alternate id, e.g. after the main listing switched platform.
  assert.equal(findItem(s, { ...h, id: "unstop-1", alternates: [] })!.key, "devfolio-1");
  // Tracking an already-tracked event just moves its stage.
  s = track(s, { ...h, id: "unstop-1", alternates: [] }, "registered", t1);
  assert.equal(Object.keys(s.items).length, 1);
  assert.deepEqual(s.items["devfolio-1"].history.map((x) => x.stage), ["saved", "registered"]);
  assert.equal(setStage(s, "devfolio-1", "registered", t1), s); // no-op keeps identity (no extra write)
  s = setNotes(s, "devfolio-1", "Team: Asha, Ravi", t1);
  assert.equal(s.items["devfolio-1"].notes, "Team: Asha, Ravi");
  assert.equal(nextStage("registered"), "team");
  assert.equal(nextStage("submitted"), undefined);
  assert.equal(countByStage(s).registered, 1);
  assert.deepEqual(untrack(s, "devfolio-1").items, {});
});

test("tracker: refresh from feed, migrate old marks, timeline", () => {
  const h = { ...sample(), id: "devfolio-1", deadline: "2026-12-10T00:00:00Z", endDate: "2026-12-12T00:00:00Z" };
  let s = track(EMPTY, h);
  assert.equal(refreshFromFeed(s, [h]), s); // nothing changed → same object
  const moved = { ...h, deadline: "2026-12-11T00:00:00Z", alternates: [{ id: "mlh-x", source: "mlh" as const, url: "https://m.co" }] };
  s = refreshFromFeed(s, [moved]);
  assert.equal(s.items["devfolio-1"].snapshot.deadline, "2026-12-11T00:00:00Z");
  assert.ok(s.items["devfolio-1"].ids.includes("mlh-x"));
  const other = { ...sample(), id: "unstop-7" };
  const m = migrateLegacy(EMPTY, { saved: ["devfolio-1"], applied: ["unstop-7"] }, [h, other]);
  assert.equal(m.items["devfolio-1"].stage, "saved");
  assert.equal(m.items["unstop-7"].stage, "registered");
  const it = s.items["devfolio-1"];
  assert.equal(timeline(it, +new Date("2026-12-09T00:00:00Z")), "open");
  assert.equal(timeline(it, +new Date("2026-12-11T12:00:00Z")), "closed");
  assert.equal(timeline(it, +new Date("2026-12-13T00:00:00Z")), "over");
});

test("tracker: backups are validated and merged by newest change", () => {
  const h = { ...sample(), id: "a" };
  const mine = setNotes(track(EMPTY, h, "saved", new Date("2026-12-01T00:00:00Z")), "a", "old", new Date("2026-12-01T00:00:00Z"));
  const theirs = setNotes(track(EMPTY, h, "team", new Date("2026-12-02T00:00:00Z")), "a", "new", new Date("2026-12-02T00:00:00Z"));
  const parsed = parseState(JSON.parse(JSON.stringify({
    ...theirs,
    items: { ...theirs.items, bad: { stage: "nope" }, evil: { ...theirs.items.a, snapshot: { title: "x", url: "javascript:alert(1)" } } },
  })));
  assert.deepEqual(Object.keys(parsed.items), ["a"]); // bad stage and non-http link dropped
  const merged = mergeStates(mine, parsed);
  assert.equal(merged.items.a.notes, "new");
  assert.equal(merged.items.a.stage, "team");
  assert.equal(mergeStates(parsed, mine).items.a.notes, "new"); // older copy never overwrites newer
});

test("company programs: data file is well formed", () => {
  const programs = loadPrograms();
  assert.ok(programs.length >= 15);
  assert.equal(new Set(programs.map((p) => p.id)).size, programs.length);
  for (const p of programs) {
    assert.ok(/^https:\/\//.test(p.url), p.id);
    assert.ok(/^https:\/\//.test(p.source), p.id);
    assert.ok(p.opensIn.every((m) => Number.isInteger(m) && m >= 1 && m <= 12), p.id);
    assert.ok(p.match.length && p.match.every((r) => r.length && r.every((x) => x === x.toLowerCase())), p.id);
    if (p.perks.length && p.perksNote) assert.ok(p.perksSource, `${p.id} perks need a source`);
  }
});

test("company programs: matching listings, opening months, open editions", () => {
  const programs = loadPrograms();
  const byId = (id: string) => programs.find((p) => p.id === id)!;
  const ev = (title: string, extra: Partial<Hackathon> = {}): Hackathon =>
    ({ ...sample(), id: `x-${title}`, title, organizer: undefined, ...extra });
  assert.ok(programMatches(byId("amazon-ml-challenge"), ev("Amazon ML Challenge 2027")));
  assert.ok(programMatches(byId("flipkart-grid"), ev("Flipkart GRiD 9.0")));
  assert.ok(!programMatches(byId("flipkart-grid"), ev("Grid Hackathon")));
  assert.ok(programMatches(byId("smart-india-hackathon"), ev("Smart India Hackathon 2027")));
  // College qualifiers for SIH are not SIH itself.
  assert.ok(!programMatches(byId("smart-india-hackathon"), ev("Smart India Hackathon 2026 – VSSUT Burla Internal Hackathon")));

  // Imagine Cup is open on Microsoft's site until 28 Feb 2027, then drops out.
  const dec = new Date("2026-12-04T10:00:00Z");
  assert.deepEqual(programEvents(programs, dec).map((h) => h.id), ["company-microsoft-imagine-cup"]);
  assert.equal(programEvents(programs, new Date("2027-03-02T00:00:00Z")).length, 0);
  // No published time: shown as the calendar date 28 Feb, not shifted to 1 Mar in IST.
  assert.equal(countdown(programEvents(programs, dec)[0], +dec).big, "28 Feb");

  // A platform listing of a program gets its perks and the company site as a second place to apply;
  // our own row for the same program is dropped in favour of the richer platform row.
  const amazon = ev("Amazon ML Challenge 2027", { id: "unstop-77", source: "unstop" });
  const own = { ...programEvents(programs, dec)[0], id: "company-amazon-ml-challenge", title: "Amazon ML Challenge" };
  const out = attachPrograms([amazon, own, ev("Some College Hack")], programs);
  assert.equal(out.length, 2);
  const tagged = out.find((h) => h.id === "unstop-77")!;
  assert.equal(tagged.company!.programId, "amazon-ml-challenge");
  assert.deepEqual(tagged.alternates!.map((a) => a.id), ["company-amazon-ml-challenge"]);
  assert.equal(out.find((h) => h.title === "Some College Hack")!.company, undefined);

  // When does it usually open next, seen from December 2026?
  assert.deepEqual(nextOpening([1, 2, 3], dec), { date: "2027-01-01T00:00:00.000Z", soon: true });
  assert.deepEqual(nextOpening([6, 7], dec), { date: "2027-06-01T00:00:00.000Z", soon: false });
  assert.deepEqual(nextOpening([11, 12, 1, 2], dec), { date: "2026-12-01T00:00:00.000Z", soon: true });

  const feed = attachPrograms(programEvents(programs, dec), programs);
  const views = programViews(programs, feed, dec);
  assert.equal(views.find((v) => v.id === "microsoft-imagine-cup")!.state, "open");
  const grid = views.find((v) => v.id === "flipkart-grid")!;
  assert.equal(grid.state, "upcoming");
  assert.equal(grid.opensLabel, "Jun – Jul");
});

test("company programs: filters and tracking before a program opens", () => {
  const programs = loadPrograms();
  const now = new Date("2026-12-04T10:00:00Z");
  const plain = { ...sample(), id: "plain", deadline: "2026-12-20T00:00:00Z" };
  const infy = attachPrograms([{ ...sample(), id: "infy", title: "HackWithInfy 2027", deadline: "2026-12-20T00:00:00Z" }], programs)[0];
  const amazon = attachPrograms([{ ...sample(), id: "amz", title: "Amazon ML Challenge 2027", deadline: "2026-12-20T00:00:00Z" }], programs)[0];
  const ids = (f: Partial<Filters>) => applyFilters([plain, infy, amazon], { ...DEFAULT_FILTERS, ...f }, +now).sure.map((h) => h.id);
  assert.deepEqual(ids({ companyOnly: true }).sort(), ["amz", "infy"]);
  assert.deepEqual(ids({ hiring: true }), ["infy"]); // Amazon's listed perk is cash only
  assert.equal(filtersFromQuery(filtersToQuery({ ...DEFAULT_FILTERS, hiring: true })).hiring, true);

  // Track Flipkart GRiD in December; in June the platform listing arrives and is the same tracker item.
  const view = programViews(programs, [], now).find((v) => v.id === "flipkart-grid")!;
  let s = track(EMPTY, programAsHackathon(view), "saved", now);
  assert.equal(s.items["company-flipkart-grid"].snapshot.opensHint, "Usually opens Jun – Jul");
  const june = attachPrograms([{ ...sample(), id: "unstop-9", source: "unstop", title: "Flipkart GRiD 9.0", deadline: "2027-07-07T00:00:00Z" }], programs);
  assert.equal(findItem(s, june[0])!.key, "company-flipkart-grid");
  s = refreshFromFeed(s, june);
  assert.equal(s.items["company-flipkart-grid"].snapshot.deadline, "2027-07-07T00:00:00Z");
  assert.equal(s.items["company-flipkart-grid"].snapshot.opensHint, undefined);
});

test("SEO: events JSON-LD is safe inside <script> and lists only events with a start date", () => {
  const now = +new Date("2026-12-04T10:00:00Z");
  const evil = { ...sample(), id: "a", title: "Hack</script><script>alert(1)</script>", startDate: "2026-12-10T00:00:00Z", deadline: "2026-12-09T00:00:00Z", mode: "online" as const };
  const noStart = { ...sample(), id: "b", startDate: undefined, deadline: "2026-12-09T00:00:00Z" };
  const closed = { ...evil, id: "c", deadline: "2026-12-01T00:00:00Z" };
  const out = eventsJsonLd([evil, noStart, closed], now);
  assert.ok(!out.includes("<"));
  const doc = JSON.parse(out);
  assert.equal(doc.itemListElement.length, 1);
  assert.equal(doc.itemListElement[0].item.name, evil.title); // the text itself survives the escaping
  assert.equal(doc.itemListElement[0].item.location["@type"], "VirtualLocation");
});

test("formatting is plain arithmetic (same on server and browser)", () => {
  assert.equal(groupIN(1234567), "12,34,567");
  assert.equal(groupIN(100000), "1,00,000");
  assert.equal(groupIN(999), "999");
  assert.equal(fullDateTime("2026-12-04T18:00:00Z"), "4 Dec 2026, 11:30 pm IST");
  assert.equal(fullDateTime("2026-12-04T06:35:00Z"), "4 Dec 2026, 12:05 pm IST");
  assert.equal(shortDate("2026-12-04T19:00:00Z"), "5 Dec"); // after 18:30 UTC it's already tomorrow in India
});

(async () => {
  await testAsync("paged fetch reports failed pages and the page cap", async () => {
    const asked: number[] = [];
    const get = async (p: number) => {
      asked.push(p);
      if (p === 3) throw new Error("HTTP 502");
      return { page: p };
    };
    const r = await fetchPaged({ first: { page: 1 }, totalPages: 40, max: 5, concurrency: 2, get });
    assert.deepEqual(asked.sort((a, b) => a - b), [2, 3, 4, 5]);
    assert.deepEqual(r.responses.map((x) => x.page), [1, 2, 4, 5]);
    assert.deepEqual(r.warnings, ["1 of 5 pages didn’t load", "only the first 5 of 40 pages were read"]);
    const clean = await fetchPaged({ first: { page: 1 }, totalPages: 1, max: 5, concurrency: 2, get });
    assert.deepEqual(clean, { responses: [{ page: 1 }], warnings: [] });
  });
  console.log(`\n${passed} tests passed`);
})();
