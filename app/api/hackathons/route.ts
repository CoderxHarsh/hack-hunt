import { getFeed } from "@/lib/aggregate";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const feed =
    process.env.HACKHUNT_MOCK === "1" ? (await import("@/lib/mock")).mockFeed() : await getFeed();
  const healthy = feed.hackathons.length > 0;
  return Response.json(feed, {
    headers: {
      // Cache at the CDN for 1 hour, and serve stale for at most 1 more hour while refreshing.
      // The client also drops events whose deadline passed, so stale data never shows closed events.
      "Cache-Control": healthy
        ? "public, s-maxage=3600, stale-while-revalidate=3600"
        : "no-store",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
