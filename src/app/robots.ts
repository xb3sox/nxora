import type { MetadataRoute } from "next";

import { siteUrl } from "@/lib/site-url";

/**
 * robots.txt as a Next metadata route (replaces the legacy static
 * public/robots.txt, which had no Sitemap reference).
 *
 * Semantics preserved from the static file plus the API surface:
 * - one wildcard group is enough — the legacy per-bot groups (Googlebot,
 *   Bingbot, Twitterbot, facebookexternalhit) all repeated the wildcard
 *   rules verbatim, and robots.txt "most specific group wins" made them
 *   identical to "*" in effect. Social preview crawlers therefore keep
 *   the same access they had under the static file.
 * - "/" (the marketing landing) stays crawlable; "/app" (private,
 *   noindex workspace) and "/api" (data routes) are disallowed.
 * - the sitemap pointer is absolute and derived from the same siteUrl()
 *   helper as metadataBase, so the two can never disagree.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/app", "/api"],
    },
    sitemap: new URL("/sitemap.xml", siteUrl()).toString(),
  };
}
