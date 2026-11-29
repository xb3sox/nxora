/**
 * Canonical site origin — the ONE source of truth for every generated
 * absolute metadata URL: metadataBase (layout.tsx), sitemap.xml (sitemap.ts)
 * and robots.txt (robots.ts).
 *
 * NEXT_PUBLIC_SITE_URL is the established swap point for the production
 * domain (ROADMAP register #16 — "set the env when the production domain
 * arrives"). Until the founder supplies it, every environment falls back to
 * the dev origin so generated URLs stay valid and resolvable; the fallback
 * mirrors the metadataBase decision already shipped in layout.tsx.
 */
export function siteUrl(): string {
  return process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
}
