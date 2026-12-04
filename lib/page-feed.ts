import { getFeed } from "./aggregate";
import type { FeedResponse } from "./types";

/**
 * The feed for a server-rendered page (ISR). Every source failed: during a background rebuild, throw so Next keeps
 * the last good page online; at build time, return null and let the browser fetch the list itself.
 */
export async function loadPageFeed(): Promise<FeedResponse | null> {
  const feed = process.env.HACKHUNT_MOCK === "1" ? (await import("./mock")).mockFeed() : await getFeed();
  if (feed.hackathons.length) return feed;
  if (process.env.NEXT_PHASE !== "phase-production-build") throw new Error("Feed empty: keeping the previous page");
  return null;
}
