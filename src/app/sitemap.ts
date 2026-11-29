import type { MetadataRoute } from "next";

import { siteUrl } from "@/lib/site-url";

/**
 * Marketing-route sitemap.
 *
 * Route inventory (the only real pages in src/app):
 * - "/"     — the public marketing landing (server component + client
 *             <MarketingSite/>); the ONLY indexable URL.
 * - "/app"  — the private workspace behind the partner gate; noindex
 *             (route metadata) and disallowed in robots.ts — excluded here.
 * - "/api"  — data routes, not pages — excluded here.
 *
 * The marketing page's sections (#product, #features, #how-it-works,
 * #day-flow, #showcase, #channels, #pricing, #faq, #get-started) are
 * in-page anchors on this single URL, not separate routes, so they are
 * not listed individually — one URL, all sections.
 *
 * The origin comes from the shared siteUrl() helper (NEXT_PUBLIC_SITE_URL
 * with a dev fallback) so sitemap.xml, robots.txt and metadataBase can
 * never disagree.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: new URL("/", siteUrl()).toString(),
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 1,
    },
  ];
}
