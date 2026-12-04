import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { normalizeDevpost, parseDevpostDates } from "../lib/sources/devpost";
import { normalizeDevfolio } from "../lib/sources/devfolio";
import { normalizeUnstop } from "../lib/sources/unstop";
import { normalizeHackerEarth } from "../lib/sources/hackerearth";
import { parseMlhHtml, parseMlhDate } from "../lib/sources/mlh";
import { eventKey, finalize } from "../lib/aggregate";
import { hasMark, idsOf, sourcesOf } from "../lib/types";
import { isClosed } from "../lib/status";
import { countdown } from "../lib/format";
import { DEFAULT_FILTERS, applyFilters, filtersFromQuery } from "../lib/filters";

const fx = (f: string) => readFileSync(join(__dirname, "fixtures", f), "utf8");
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
  const items = JSON.parse(fx("devpost.json")).hackathons.map(normalizeDevpost);
  const [kiro, , devweek, sussex, stan] = items;
  assert.equal(kiro.mode, "online");
  assert.equal(kiro.prizeText, "$100,000");
  assert.equal(kiro.prizeUSD, 100000);
  assert.ok(kiro.tags.includes("Beginner friendly"));
  assert.ok(kiro.image!.startsWith("https://"));
  assert.equal(devweek.mode, "hybrid");
  assert.equal(devweek.status, "upcoming");
  assert.equal(sussex.mode, "in-person");
  assert.equal(sussex.prizeUSD, undefined);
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
  assert.ok(items[1].tags.includes("Solo allowed"));
  assert.ok(items[2].tags.includes("Paid entry"));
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
});

test("hackerearth normalize", () => {
  const [h] = JSON.parse(fx("hackerearth.json")).response.map(normalizeHackerEarth);
  assert.equal(h.status, "open");
  assert.equal(h.endDate, "2027-01-17T17:30:00.000Z");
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
  const dp = JSON.parse(fx("devpost.json")).hackathons.map(normalizeDevpost);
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
  const dp = JSON.parse(fx("devpost.json")).hackathons.map(normalizeDevpost);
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
  const marks = { saved: new Set<string>(), applied: new Set<string>() };
  assert.equal(applyFilters(out, { ...DEFAULT_FILTERS, sources: ["unstop"] }, marks, +now).length, 1);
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
  const marks = { saved: new Set<string>(), applied: new Set<string>() };
  assert.equal(applyFilters([h], DEFAULT_FILTERS, marks, +new Date("2026-12-04T11:00:00Z")).length, 1);
  assert.equal(applyFilters([h], DEFAULT_FILTERS, marks, +new Date("2026-12-04T12:30:00Z")).length, 0);
});

test("old share links with removed status values still work", () => {
  const f = filtersFromQuery("statuses=ongoing,open&modes=online,moon");
  assert.deepEqual(f.statuses, ["open"]);
  assert.deepEqual(f.modes, ["online"]);
});

console.log(`\n${passed} tests passed`);
