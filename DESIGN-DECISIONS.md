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

---

## 13. Bilingual EN/AR architecture (marketing site v2)

**Decision:** client-side language store instead of route-based i18n. `src/components/marketing/lang.tsx` — module-level store + `useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)`: server always renders EN; after hydration React re-renders in the stored/detected language with zero hydration-mismatch warnings (getServerSnapshot keeps the first client render identical to SSR). Persistence: `localStorage["nexora-lang"]`. First paint for returning Arabic visitors: a pre-paint inline script in `src/app/page.tsx` sets `<html lang=ar dir=rtl>` before React hydrates (frame correct immediately; text swaps at hydration). `LangSync` keeps `<html lang/dir>` in step on every later change. `/app` is untouched (it owns its own i18n stack).

**RTL discipline (enforced across all 16 marketing files):**
- Logical utilities only: `ms-/me-/ps-/pe-/start-/end-/text-start/text-end`; zero physical `left/right/text-left` in layout (audit: only symmetric decorative centering `left-1/2` remains, exempt).
- Directional icons flip via `rtl:-scale-x-100` (ArrowRight in CTAs); diagonal icons (ArrowUpRight) and semantic icons (Check, ShieldCheck) never flip.
- Arabic typography rule: NEVER `uppercase`/`tracking-*`/`font-mono` on Arabic (letter-spacing breaks Arabic ligatures; Arabic has no case). `microClass(isAr)` helper switches mono-microcopy to clean Arabic semibold. `tracking-tight` dropped from headings when `isAr`. Fonts: `html[dir=rtl] body` → IBM Plex Sans Arabic (already wired in globals.css from the preset commit).
- Radix Sheet side flips by dir (`side={isAr ? "left" : "right"}`); Accordion triggers forced `text-start`.
- The sample WhatsApp voice note stays `dir="rtl" lang="ar"` even on the EN page — it demonstrates Arabic-first truthfully.

**Copy deck:** `copy.ts` exports the bilingual dictionary + typed arrays (TRUST_CHIPS, CHANNEL_CHIPS, LEDGER_ROWS, STEPS, INTEGRATIONS, OPERATOR_CARDS, DAY_EVENTS, TIERS, FAQ). Sections are layout-only; subagents were partitioned by file and required to resolve every string from the deck (zero invented copy — verified in their reports).

**Section changes vs v1:** hero visual rebuilt as a vertical story (WhatsApp voice note card → pulsing connector → opportunity card with match), floating "You confirm first" chip; stats band (`capability-stats.tsx`, deleted) replaced by `day-flow.tsx` ("A day with NEXORA", ledger-of-the-morning); integrations anchor renamed `#integrations` → `#channels`; jargon removed everywhere (no "append-only", "UNVERIFIED", "gates", "protocol bridge" in user-facing copy); statuses honest: Ready / Beta / Coming soon (WhatsApp bridge stays Beta — the unofficial-protocol disclosure now lives in FAQ Q2).

**Theme + language toggles:** nav adds next-themes Sun/Moon (mounted-guard via `useSyncExternalStore` empty-store pattern to satisfy `react-hooks/set-state-in-effect` — no setState-in-effect) and an EN/ع segmented switch. Hydration-bug found & fixed in QA: theme toggle's `aria-label` used `resolvedTheme` unguarded → SSR/client mismatch; now gated by `mounted`.

**AI ecosystem decision (founder directive "Vercel or Mastra"):** Vercel AI SDK adopted — `ai` v7 + `@ai-sdk/openai-compatible`, with `src/lib/ai/provider.ts` bridging the mandated z-ai backend into an OpenAI-compatible model handle (`zaiModel()`, non-streaming, error-safe). Mastra declined: it is an orchestration layer that would add a framework around one small, deterministic pipeline; the AI SDK covers the model interface, and connector triage (`src/lib/ai/triage.ts`) runs through it. Revisit Mastra only if durable multi-step agent workflows become a requirement.

**QA evidence (agent-browser, this session):** EN/AR × light/dark × 1440px & 390px; RTL mirror verified on nav/drawer(chips/cards/arrows); Arabic FAQ interaction; drawer opens from left in RTL; reload persists AR; `/app` handoff intact (partner gate); zero console errors after the hydration fix. Artifacts: /tmp/qa-*.png.

**Files:** new `lang.tsx`, `copy.ts`, `day-flow.tsx`; rewritten all marketing sections + `page.tsx` (metadata, JSON-LD, lang-boot script); `mockups.tsx` (bilingual primitives + animated waveform + AiChip/ConfirmedChip); `section-heading.tsx` (bilingual eyebrow/heading styles); `nav.tsx` (toggles + sheet side); deleted `capability-stats.tsx`; `globals.css` (+`nx-wave` keyframe, reduced-motion-clamped).

---

## 14. Production-hardening cycle (this session)

**Trigger:** founder directive — complete product transformation, auth/database fix, deploy fix, no AI slop, less talk more visuals, Arabic everywhere, technical jargon removed from user-facing copy.

**D1. Authentication hardened (C1).** Cookie value is now `v1.<userId>.<expiresAtMs>.<HMAC-SHA256(base64url)>` verified timing-safely in `getSessionUser`; sign-in requires `NEXORA_ACCESS_CODE` (constant-time compare; default `nexora` surfaced in the gate ONLY when no env code is configured) or the internal service token or an existing valid session (profile switching stays friction-free). Anonymous `GET /api/session` returns the roster without emails and includes `accessCodeConfigured`. Rate limit: 10 sign-in attempts / 5 min / IP. Connector service signs in via `x-internal-token` (mini-services/connector-service/index.ts). All flows live-verified (401 wrong code → 200 correct → emails revealed only authenticated → anon API 401 → service token 200 → 429 on flood).

**D2. Deploy root cause (C2).** `next build` was failing on: (a) `ui/resizable.tsx` using react-resizable-panels v2 names against v3.0.6 — rewritten to `PanelGroup`/`PanelResizeHandle` API; (b) `mini-services/**` inside tsconfig scope (Bun's `import.meta.dir`) — excluded; they are independent Bun projects. Typecheck gate now clean; this was the "Sorry, there was a problem deploying the code" root cause class (type errors fail the build per next.config comment).

**D3. Database initialization reliability (C3).** `db:seed` script (seed.ts + seed-mission-control.ts) added to package.json; both seeds re-run; the gate's empty state rewritten in plain bilingual language. Seeds upsert the two real principals by email — sessions/ownership stay stable across reseeds (existing behavior preserved).

**D4. Matches revived on the home screen (C4).** New "Suggested matches" Command Center section consumes the dashboard payload that already shipped match objects: ScoreRing, A↔B, matched-criteria count, expandable per-criterion "Why it matches", missing info, next action, Accept/Dismiss → `POST /api/matches` (Accept marks both opportunities MATCHED), then `nexora:refresh`. The stat tile scrolls to the panel instead of dead-ending in Connections. Design note: reasons live behind a `<details>` disclosure so the panel stays scannable — explainability without noise.

**D5. Token layer (H2).** Added to globals.css `:root`/`.dark`/`@theme`: `--blue` #386bff (the brand Electric Blue, finally a token), `--amber` #f0a13c, `--violet` #8b5cf6, and **auto-swapping tint text tokens** (`--tint-teal-text` #1d7a6b light / #5fd0bd dark; same pattern amber, violet) exposed as `text-teal-strong`, `text-amber-strong`, `text-violet-strong` — this removes every `dark:text-[hex]` variant from badge/component code. ScoreRing now uses `var(--teal)` / `var(--blue)` / `var(--muted-foreground)`. Rule recorded: **no raw hex in component code; new colors enter via globals.css tokens.**

**D6. Self-translating badges.** `StatusBadge`/`PriorityBadge` read `lang` from the store and render human labels (statusLabels/priorityLabels maps, exported for reuse with `useEnumLabels()`); unknown enums degrade to the raw value rather than crashing. Rationale: every badge consumer across six views gets correct Arabic with zero call-site churn.

**D7. Container width rule.** Two tiers only: Command Center `max-w-[1200px]` (dashboard density), every other view `max-w-[900px]`. The AI view's 860px centering anomaly and settings/connections 800/1000 outliers are gone. Filter-idiom rule recorded: pills = facets with counts (inbox), Segmented = binary/ternary status, Select = high-cardinality fields — three idioms with jobs, not accidents.

**D8. Marketing CTAs grounded (H3).** "Request access" (footer + org pricing tier) → `mailto:basem@nexora.sa?cc=ibrahem@nexora.sa&subject=NEXORA access request` — the partners' real addresses from the product's own records; no fabricated form, no fake email. Featured tier keeps `/app`.

**D9. i18n completion (H1, T-i18n subagent).** +44 dictionary keys; ten files swept; every workflow enum (status/priority/channel/ledger type/relationship kind/intro status/evidence subject+kind) renders bilingual human labels; settings misuse fixed (`setupRequired`, `tokenFetchFailed`, explicit audit error state); GlobalSearch/TopBar/QuickCapture/StickyFooter fully localized. **Evidence-backed jargon removal:** "Reference (dedup / idempotency)" → "Reference (optional)"; "Seed the database first" → plain-language gate; "Private two-partner deployment" → "Built for two partners".

**D10. Bilingual AR/EN correctness details.** Command Center greeting is time-aware in Arabic; Arabic dates use `ar-SA-u-ca-gregorian` (Gregorian, matching Gulf business usage); gate footer localized ("شبكة الأعمال الذكية — للشركاء فقط").

**Verification evidence (this cycle):** `tsc --noEmit` clean · `eslint` clean · six auth flows live-verified via curl · dashboard matches live-verified (2 suggestions, top score 100) · seeds verified (2/14/29/14/44) · auth gate + matches panel + bilingual badges browser-verified (§15).

**Open (honest):** production deploy must be re-triggered on the platform (sandbox cannot run the platform's publish); row-level delete menus (M3); cursor pagination (M4); AGENTS.md R5 update (M8); schema comment fix (M9).

## 15. Browser QA evidence (this cycle — agent-browser, real Chromium)

| Check | Result |
|---|---|
| Marketing `/` desktop 1440px EN | Story hero (voice note → opportunity → match), Sample honesty tag, zero console errors |
| Marketing mobile 390px EN | Responsive stack, CTAs ≥44px, trust chips wrap cleanly |
| Sign-in gate EN | Partner buttons + access-code field; wrong code → inline red "Incorrect code — try again."; hint shown only when default code active |
| Sign-in flow | nexora → Command Center lands, session persists across reloads |
| Command Center EN light | 5 stat tiles, priority opps with self-translating badges (Urgent/High/Private/Shared), follow-ups, **Suggested matches panel**: score ring 100, A↔B, "7 of 7 matched criteria", expandable Why-it-matches |
| Match Accept interaction | Clicked Accept → suggested count 2→1; `/api/opportunities` shows MATCHED status; `nexora:refresh` re-poll verified |
| Arabic RTL desktop | Full mirror (sidebar right), "مساء الخير" time-aware greeting, Arabic badges (عاجلة/عالية/مشترك/خاص), Arabic filter pills with counts, Gregorian Arabic dates (١٧ نوفمبر), matches panel fully Arabic |
| Dark mode | `.dark` verified on html; navy surfaces, tint text auto-brightens; persists across / and /app |
| Views swept (AR + dark) | Inbox (bilingual filters/channels/statuses), Network (tabs, visibility badges, Arabic names), Connections (health tiles, WhatsApp/Telegram cards, honest idle state) |
| Mobile app 390px AR + dark | Pills nav, RTL, tiles stack, no overflow |
| Runtime errors | Zero after fixes; two real bugs caught and fixed during QA (see below) |

**Bugs caught by browser QA and fixed:**
1. Dashboard returned raw match rows (no embedded a/b) → Command Center crash `reading 'id'`. Fix: `src/lib/matching.ts` extracted (scoreOpposites/nextAction shared); dashboard hydrates rows with permission-filtered opportunities, JSON-parses reasons/missing, computes action. Live-verified payload shape.
2. `ar-SA-u-ca-gregorian` tag rejected by Chrome Intl → Arabic view crash. Fix: `calendar: "gregory"` option form across all 7 views (also normalizes every view to Gregorian, closing audit item M7 everywhere).

**Docs hygiene closed:** schema comment now lists PROCESSING; AGENTS.md R5 updated to the two-route reality (marketing `/`, app `/app`).

---

## D-14 — Publish/deploy failure: root cause and layered fix (2026-11-17)

**Symptom:** repeated "Sorry, there was a problem deploying the code" for nxora.space-z.ai.

**Diagnosis (reproduced in an isolated fresh-clone simulation, no platform logs needed):**
1. `.env` and `db/*.db` are git-ignored → a fresh deploy container has **no DATABASE_URL at all** → PrismaClientInitializationError on first DB touch → every API route 500s → deploy health check fails.
2. bun blocks lifecycle scripts without `trustedDependencies` → `@prisma/client` postinstall never runs → generated client missing on fresh installs.
3. `db/custom.db` absent → even a correct URL finds no tables.
(Locally this was masked: Next traced `.env` + the DB into the standalone bundle because the files exist on the dev machine.)

**Fix — self-provisioning deploy, three layers:**
- `package.json`: build chain is now `prisma generate && bun prisma/provision.ts && next build && cp … && cp -r db .next/standalone/`; added `trustedDependencies` (prisma, @prisma/client, sharp, esbuild) so bun runs the client postinstall.
- `prisma/provision.ts`: idempotent deploy-time provisioning — healthy DB → untouched; missing/empty → `prisma db push` + both deterministic seeds. Uses absolute `file:` URL (Prisma resolves relative SQLite URLs against the schema dir — unsafe across contexts).
- `src/lib/db.ts`: runtime `DATABASE_URL` fallback → `db/custom.db` at CWD, then `.next/standalone/db/`. `.env.example` documents every variable with its fallback.

**Proof:** fresh clone simulation (no .env, no db, no .prisma) → `bun run build` → provisioned+seeded → standalone boot with zero env → `/`, `/app`, `/api/health`, `/api/session` all 200 with real data. The user must re-run **Publish** to pick this up.

## D-15 — Identity evolution: "Morning Brief" horizon system (2026-11-17)

- **Display serif (Fraunces)** added as `--font-display` → `font-display` utility. Latin headlines editorialize; Arabic falls through per-glyph to IBM Plex Sans Arabic (no fake italics on Arabic script).
- All next/font variables moved to `<html>` — `:root` token chains (`--nx-display`) reference them; variables on `<body>` made any root-level chain invalid at computed-value time (silent → font fell back to sans). Classic pitfall, now documented here.
- **`.horizon-band`** — the signature surface: deep-navy gradient + teal/blue glows + dot grid + grain. Used at exactly one hero moment per screen (Command Center briefing, Inbox capture strip, Deal Room settlement, AI, landing hero). `.glass-tile` for translucent KPI tiles inside it.
- Ambient canvas deepened (band 5.5%, glows 6–7%, dot grid layer) — still transform-only animation, still fully gated under `prefers-reduced-motion`.
- MC self-testing decision: per platform rules no ad-hoc test files; MC's own verification engine (14 real probes) is the self-check mechanism, executed via `POST /api/mission-control/verify` and after every reconcile.
