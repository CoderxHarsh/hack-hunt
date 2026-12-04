import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    // The JSON API is for apps, and /tracker is each visitor's own board.
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/tracker"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
