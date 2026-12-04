import { getFeed } from "@/lib/aggregate";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const feed =
    process.env.HACKHUNT_MOCK === "1" ? (await import("@/lib/mock")).mockFeed() : await getFeed();
  const healthy = feed.hackathons.length > 0;
  return Response.json(feed, {
    headers: {
      // Cache at the CDN for 1 hour, serve stale for a day while refreshing in the background.
      "Cache-Control": healthy
        ? "public, s-maxage=3600, stale-while-revalidate=86400"
        : "no-store",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
