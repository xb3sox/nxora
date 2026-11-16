# NEXORA — Marketing Site Design Decisions

Task 3-a · Public site at `/`, app relocated to `/app`.
Binding inputs: `UX-RESEARCH.md` (facts + integrity policy), `docs/BRAND_STRATEGY.md` (voice: "confident and precise; never hype"), shadcn preset `radix-nova` (stone oklch, IBM Plex Sans, lucide).

---

## 1. Design direction & rationale

**Premium monochrome, one accent.** The page is built on the same token set as the product (`--background`, `--card`, `--border`, `--muted-foreground`, `--radius*`) so the marketing site and the app feel like one system. Near-black `--primary` carries all weight; `--teal` (#36b7a0 light / #45c7b1 dark) is the only expressive color and is rationed to: evidence/verified states, the two pipeline connectors, glow orbs, status dots, and CTA adjacency. Everything else is stone monochrome — the Linear/Vercel convention of "muted base + one accent" (UX-RESEARCH.md §7).

**Contrast discipline.** Teal is *never* used as small-text color on light surfaces (its contrast on white is ~2.4:1). Chips that signal state use `text-foreground`/`text-muted-foreground` with a teal *dot*; the only solid-teal fill candidates (the old "Recommended" badge) were reverted to the near-black default badge to keep AA. Teal appears as borders at 30–40% alpha, 5–10% fills under dark text, icons, and dots.

**Atmosphere without images.** All ambience is pure CSS: masked dot grids (`bg-[radial-gradient(var(--border)_1px,transparent_1px)]` + `[mask-image:radial-gradient(...)]`), radial gradient washes, and two slow-drifting blur orbs (`animate-nx-drift`). Zero raster assets, so the site ships light and never fakes a product screenshot.

**Product truth as visual language.** Every "screenshot" is a real HTML/CSS miniature of real UI states (Command Center stats, opportunity row, evidence chips, ledger rows, voice-note bubble, RTL card), each labeled **"Illustrative"** when sample numbers are visible (research §9.6). This is the site's signature move: the UI itself — UNVERIFIED chips, mono source refs, `nxt_…`-style mono labels — becomes the brand.

## 2. Token usage

- Neutrals: `bg-background`, `bg-card`, `border-border`, `text-muted-foreground`, `bg-muted/30` bands (stats, footer). No raw hex anywhere except the preserved app route.
- Accent: `--teal` via utilities `bg-teal/10`, `border-teal/30`, `text-teal` (icons/dots only), `shadow-[0_0_8px_var(--teal)]` for the traveling pulse.
- Radii: cards `rounded-3xl` (≈22px), tiles/inner mockups `rounded-xl/2xl`, chips `rounded-full`. Generous radii per the nova preset's extended scale.
- Fonts: IBM Plex Sans (`--font-sans`) everywhere; Geist Mono (`font-mono`) for eyebrows, numbers, source refs, status chips; `font-arabic` (IBM Plex Sans Arabic) in the RTL mockup. `.tabular-nums` on all figures.
- Dark mode: full parity for free by consuming tokens; no `.dark` overrides were needed in marketing code.

## 3. Typography scale

- Hero H1: `text-5xl sm:text-6xl lg:text-7xl`, `tracking-tight`, `text-balance`; second clause muted for rhythm.
- Section H2: `text-3xl sm:text-4xl md:text-[2.75rem]`, `tracking-tight`.
- Eyebrow: `font-mono text-xs uppercase tracking-[0.22em] text-muted-foreground` — a recurring system signature.
- Body: `text-base sm:text-lg` leads; `text-sm` copy; `text-xs`/`text-[11px]` inside mockups (deliberately "product-UI small").
- All display text uses `text-balance`; headings are real `h1–h3` in document order (visible section titles use `SectionHeading`'s h2, with an sr-only h2 where the visible heading is stylistically different).

## 4. Spacing rhythm

- Sections: `py-20 md:py-28` consistently; the capability-stats band and footer use `py-20/24` with `bg-muted/30` to create quiet zones.
- Container: `max-w-6xl` (`max-w-3xl` for FAQ reading measure) with `px-4 sm:px-6 md:px-8`.
- Anchors: `scroll-mt-24` on `#how-it-works`, `#integrations`, `#pricing`, `#faq` to clear the sticky nav; `scroll-behavior: smooth` gated behind `prefers-reduced-motion: no-preference`.

## 5. Bento grid rationale

`lg:grid-cols-6` with spans **4/2 · 2/4 · 3/3**: the wide tiles carry the two things that need horizontal evidence — channel chips (capture) and the ledger rows (money); the two-span tiles are conceptual (evidence chips, matching) and stay legible via vertical stacks; the bottom 3/3 pair balances Mission Control's chip cloud against the RTL card. Collapse: single column `lg`, single column below (grid-cols-1). Hover lift (`-translate-y-1` + shadow) on all tiles, clamped under reduced motion.

## 6. Motion rules

- **Reveal:** fade + 14px (20px for the hero mockup) rise, `duration: 0.65s`, ease `[0.22, 0.61, 0.36, 1]`, `whileInView` with `once: true`, viewport margin `-72px`.
- **Stagger:** siblings 60–90ms apart (`delay = index * 0.06–0.08`).
- **Ambient CSS:** `nx-drift` 16s orb float; `nx-ride-x` 7s pulse along the How-it-works connector; `nx-ride-y` 2.8s dot between matched cards. All defined in `globals.css` and frozen to 0.01ms by the existing global reduced-motion clamp.
- **Reduced motion, three layers:** (1) the global CSS clamp in `globals.css`; (2) `Reveal` drops its hidden initial state (`initial={false}`) when `useReducedMotion()` is true — content is simply visible, and because the hook returns null during SSR/first paint the markup hydrates without mismatch; (3) `MotionConfig reducedMotion="user"` disables transform animations globally in framer-motion.

## 7. Accessibility checklist

- Landmarks: `header`/`nav` (labeled "Main", "Mobile") / `main#main` / `footer`; skip-to-content link.
- Decorative SVGs and orbs: `aria-hidden="true"`; mockups with sample data get `role="img"` + `aria-label` describing content.
- Every interactive element: `min-h-11` (44px) — nav links, sheet links, accordion triggers (`min-h-11`), all Buttons overridden to `h-11`; icon-only menu button is `size-11` with an `aria-label`.
- Focus: visible `focus-visible:ring-3 ring-ring/50` from the preset on buttons; explicit focus styles on text links; skip link becomes visible on focus.
- Headings in order; lists as `ul/li`/`ol/li` (Reveal renders as `motion.li` where it sits directly in a list).
- No auto-playing media; no content flashes; sheet is Radix (focus trap, Esc close, `aria-expanded` on trigger).

## 8. SEO implementation

- `src/app/page.tsx` (server): title "NEXORA — The Intelligent Business Network", rich description, keywords, OG (`website`, `en_US` + `ar_SA` alternate), Twitter `summary`.
- **JSON-LD** `@graph`: `SoftwareApplication` (featureList = real modules; **no `offers`, no `aggregateRating`** — nothing exists to publish) + `FAQPage` rendered from the *same* `faq-data.ts` the visible accordion uses, so structured data can never drift from visible content.
- `/app` is `noindex, nofollow` via route metadata **and** `Disallow: /app` in `robots.txt` for all bot groups.
- Known limitation (honest): no OG/Twitter image — no real OG asset exists in the repo and fabricating one violates the integrity policy; `metadataBase` is unset because the domain is unvalidated (research §10 Q7). Both are one-line additions once the founder supplies values.

## 9. Content-integrity decisions (what we refused to fabricate)

- **No logos, testimonials, customer counts, traction numbers, ratings or press** — none exist.
- **No "WhatsApp Cloud API connected"** — it is `Planned` in Integrations and "the official Meta path… planned production path" in FAQ; the bridge is `Beta` and described as the *unofficial* WhatsApp Web protocol.
- **No image-extraction claim** — the task brief suggested "images and screenshots understood" for the Connector persona, but the binding research (§9.3, F9) forbids it; the shipped copy says images are *on the roadmap* and won't be claimed before shipping.
- **No fabricated pricing** — every tier reads "Private deployment — pricing on request"; JSON-LD omits offers.
- **No real names** — personas are "The Operator"/"The Connector"; the seed identities (Khalid/Sarah) appear nowhere.
- **Numbers on mockups** (Inbox 4, Match 92, SAR 48,000…) are labeled **Illustrative** at the mockup level; the stats band uses only verifiable product facts (5 channels, 10 modules, 7 criteria, ≤2 hops, 10 gates — the 10-gate count verified in `prisma/seed-mission-control.ts`).
- The old root loading splash's legacy `#386BFF` was preserved verbatim in `/app` (mechanism copy mandated); palette migration there is a noted open item, not silently "fixed".

## 10. Route strategy

- `/` → server component (`metadata` + JSON-LD) → `<MarketingSite/>` (client, framer-motion). Imports **zero** app code — no session, store, nexora components, or API clients.
- `/app` → server page (`robots: noindex/nofollow`) → `app-client.tsx` ('use client') → `dynamic(() => import("@/components/nexora/app-shell"), { ssr: false })` — mechanism copied verbatim from the old root so the sign-in gate, session, i18n `dir` switching and theming behave identically.
- `src/components/nexora/**`, `prisma/`, and API routes untouched.

## 11. Files

Created: `src/app/app/page.tsx`, `src/app/app/app-client.tsx`, `src/components/marketing/` → `marketing-site.tsx`, `nav.tsx`, `hero.tsx`, `principles-strip.tsx`, `features-bento.tsx`, `how-it-works.tsx`, `showcase.tsx`, `integrations.tsx`, `operators.tsx`, `capability-stats.tsx`, `pricing.tsx`, `faq.tsx`, `final-cta.tsx`, `footer.tsx`, `reveal.tsx`, `section-heading.tsx`, `logo.tsx`, `mockups.tsx`, `faq-data.ts`; rewritten `src/app/page.tsx`; extended `src/app/globals.css` (3 keyframes + 3 utilities + reduced-motion-aware smooth scroll); updated `public/robots.txt`.

## 12. Open items (founder)

1. OG/Twitter image + `metadataBase` (domain unvalidated — §10 Q7).
2. "Request access" real destination (email / WhatsApp deep-link / webhook form) — currently resolves to `/app` as directed.
3. AR review of the public Arabic strings (currently dictionary-sourced only); the site itself is EN-only — a working EN/AR toggle is a natural next step.
4. Confirm ASR in production (research A6) — the voice-transcription claim follows current code.
5. Legacy `#386BFF` splash inside `/app` still pending palette migration.
