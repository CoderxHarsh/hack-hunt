import { DEGRADED_TTL_S, FULL_TTL_S, getFeed } from "@/lib/aggregate";
import { isDegraded } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const feed =
    process.env.HACKHUNT_MOCK === "1" ? (await import("@/lib/mock")).mockFeed() : await getFeed();
  // Complete feed: CDN keeps it 1h and may serve it stale for 1 more hour while refreshing.
  // A failed or partial source: only 10 minutes, so the gap heals quickly. Nothing at all: don't cache.
  // The client also drops events whose deadline passed, so a stale copy never shows closed events.
  const ttl = isDegraded(feed) ? DEGRADED_TTL_S : FULL_TTL_S;
  return Response.json(feed, {
    headers: {
      "Cache-Control": feed.hackathons.length
        ? `public, s-maxage=${ttl}, stale-while-revalidate=${ttl}`
        : "no-store",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
