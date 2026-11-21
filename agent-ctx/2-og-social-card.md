# Task 2 — OG/Twitter Social Card (ROADMAP #16)

Agent: og-social-card
Scope owned: `public/og.png`, `src/app/layout.tsx` (root metadata only), `src/app/page.tsx` (marketing metadata only), `/tmp` scratch. No other files touched (session.ts / i18n.ts / api / docs / marketing copy untouched).

## What shipped

1. **`public/og.png`** — branded 1200x630 social card, 8-bit RGB PNG, 95,365 bytes, verified exactly 1200x630 (file + PIL). Served by the dev server at HTTP 200.
2. **`src/app/layout.tsx`** — root `metadata` gained `metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000")` (silences the relative-image warning; production domain swaps later via env — the "founder-supplied domain/asset" note stays true).
3. **`src/app/page.tsx`** — `metadata.openGraph.images = [{ url: "/og.png", width: 1200, height: 630, alt: "NEXORA — Connections. Intelligence. Opportunity." }]`; `metadata.twitter` upgraded to `card: "summary_large_image"` + the same image object; existing titles/descriptions, langBoot, jsonLd, robots, keywords all untouched.

## Card design decisions (all verified against the app's actual code)

- **Background**: stone-50 `#fafaf9` (the app's viewport themeColor; `:root --background` is oklch(1 0 0) pure white — the card anchors on the stone-50/100 paper family per brand direction) + whisper white radial wash from top-left + a faint stone-400 dot grid masked to fade over the text zone.
- **Mark**: faithful redraw of the marketing `LogoMark` (src/components/marketing/logo.tsx): stone-900 #1c1917 rounded tile, white N-path (2.1 stroke), 3 white nodes, 1 emerald-600 #059669 center node. (Note: public/nexora-icon.svg still holds a stale #386BFF blue fill from an older iteration — out of my write scope, flagged for whoever owns that asset; the app UI itself uses the stone-900/emerald mark.)
- **Wordmark**: "NEXORA", IBM Plex Sans SemiBold 58px, letter-spacing 0.28em, #1c1917 — matches the marketing nav lockup.
- **Tagline**: "Connections. Intelligence. Opportunity." Plex Medium 34px with "Intelligence." in semibold italic emerald-600 — echoes the hero's italic-emerald key-word treatment.
- **Qualifier line**: "Private business network · Riyadh" — the exact hero chip string, Geist Mono Medium 18px uppercase tracking 0.16em with a small emerald pip (hero chip style).
- **Geometry**: concentric hairline rings (stone-300, masked so they dissolve before the lockup) centered off the right edge — a radar/network ripple; one emerald-600 arc (2.5px) anchors the lower-right; five stone satellite dots form a constellation from the upper ring field down to the arc. No gradients beyond the whisper wash, no blue anywhere.
- **Production method**: temp HTML in /tmp with brand woff2 fonts inlined as base64 data URIs, rasterized via agent-browser at exactly 1200x630 (1x DPR), fonts confirmed loaded via `document.fonts.check`.

## VLM critique (glm-5.3-flash via `z-ai vision`)

- Round 1 found: bottom arc node sat in the crop zone; ring field under-populated (lonely floating dot); lockup slightly high; italic accent word optically light; emerald pip read as a smudge. Fixes applied: arc shortened to end 45px above the bottom edge, 2 mid-ring nodes added, semibold italic for the accent word, pip enlarged/brightened, lockup recentered + tagline-to-eyebrow gap 32→42px.
- Round 2 verdict: **SHIP** — no clipping/overlap, crisp type, balanced composition, "no blue or purple tones detected".
- Final pass on shipped `public/og.png`: fully readable, black/white-gray/green only, "clean, modern, professional".

## Verification outputs

- `curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/og.png` → **200** (95,365 bytes).
- `file public/og.png` → `PNG image data, 1200 x 630, 8-bit/color RGB`.
- `bunx tsc --noEmit` → exit 0 (clean).
- `bun run lint` → exit 0 (clean).
- agent-browser eval on http://localhost:3000 head:
  - `og:image = http://localhost:3000/og.png`
  - `og:image:width = 1200` / `og:image:height = 630`
  - `og:image:alt = NEXORA — Connections. Intelligence. Opportunity.`
  - `twitter:card = summary_large_image`
  - `twitter:image = http://localhost:3000/og.png`
- dev.log: `/` and `/app` compile + serve 200, no errors.

## Cleanup

- `/tmp/og-card.html` removed (confirmed gone).
- Scratch generator/previews removed; agent-browser session `task-03e363425671` closed.
- Note: `/agent-ctx` at filesystem root is not writable in this sandbox — work records live at `/home/z/my-project/agent-ctx/` instead.

## Follow-up for other agents

- `public/nexora-icon.svg` (favicon) still uses the old blue `#386BFF` fill — it contradicts the no-blue brand rule and the emerald-accent `LogoMark` used everywhere in the UI. Whoever owns `public/` assets next should redraw it as the stone-900/emerald marketing mark (it is out of Task 2's write scope).
- When the founder supplies the production domain, set `NEXT_PUBLIC_SITE_URL` and swap `public/og.png` with the founder-approved asset (same path/dimensions keeps all metadata valid).
