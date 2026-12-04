import Explorer from "@/components/Explorer";
import { loadPageFeed } from "@/lib/page-feed";
import { eventsJsonLd } from "@/lib/seo";

/**
 * The list is rendered on the server so search engines and no-JS visitors get real hackathons in the HTML.
 * ISR: the page is rebuilt at most every 30 minutes in the background (not per visitor), from the same cached
 * feed the API uses. The client re-checks deadlines every minute, so a 30-minute-old page never shows closed events.
 */
export const revalidate = 1800;

export default async function Page() {
  const feed = await loadPageFeed();
  const renderedAt = Date.now();
  return (
    <>
      {feed && (
        <script
          type="application/ld+json"
          // JSON-LD for search engines: the soonest-closing events as schema.org Events.
          dangerouslySetInnerHTML={{ __html: eventsJsonLd(feed.hackathons, renderedAt) }}
        />
      )}
      <Explorer initialFeed={feed} renderedAt={renderedAt} />
    </>
  );
}
