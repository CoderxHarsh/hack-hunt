import type { Hackathon } from "./types";
import { isClosed } from "./status";

/** Canonical origin. Set NEXT_PUBLIC_SITE_URL when the site moves to its own domain. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://hack-hunt-nine.vercel.app").replace(/\/$/, "");

const MODE = {
  online: "https://schema.org/OnlineEventAttendanceMode",
  "in-person": "https://schema.org/OfflineEventAttendanceMode",
  hybrid: "https://schema.org/MixedEventAttendanceMode",
} as const;

function eventOf(h: Hackathon) {
  const place = h.location && h.mode !== "online"
    ? { "@type": "Place", name: h.location, address: { "@type": "PostalAddress", addressLocality: h.location, addressCountry: h.country } }
    : undefined;
  const virtual = { "@type": "VirtualLocation", url: h.url };
  return {
    "@type": "Event",
    name: h.title,
    url: h.url,
    startDate: h.startDate,
    endDate: h.endDate,
    eventAttendanceMode: MODE[h.mode],
    eventStatus: "https://schema.org/EventScheduled",
    location: h.mode === "online" ? virtual : h.mode === "hybrid" && place ? [place, virtual] : place ?? virtual,
    image: h.image,
    description: h.tagline ?? (h.organizer ? `Hackathon by ${h.organizer}` : undefined),
    organizer: h.organizer ? { "@type": "Organization", name: h.organizer } : undefined,
    isAccessibleForFree: h.freeEntry,
  };
}

/**
 * schema.org ItemList of the soonest-closing open events, for search results. Only events with a start date
 * qualify (search engines require one). The output is safe inside <script>: "<" is escaped, so a title from a
 * third-party listing can't close the tag.
 */
export function eventsJsonLd(list: Hackathon[], now = Date.now(), limit = 30): string {
  const items = list
    .filter((h) => h.startDate && !isClosed(h, now))
    .slice(0, limit)
    .map((h, i) => ({ "@type": "ListItem", position: i + 1, item: eventOf(h) }));
  const doc = { "@context": "https://schema.org", "@type": "ItemList", name: "Open hackathons", itemListElement: items };
  return JSON.stringify(doc).replace(/</g, "\\u003c");
}
