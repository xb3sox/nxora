# NEXORA — Brand, Identity & Design System

The single design source of truth: why the brand is what it is, how the identity is applied, and the implemented system conventions. History of the reverted expressive identity (D16) is in [DECISIONS.md](DECISIONS.md).

## 1. Brand

- **Name**: NEXORA — *nexus* (the connection point) + *-ora* (evokes *aura*/*nova* — opportunity emerging). Abstract and suggestive, not descriptive: positions NEXORA as a category creator — "The Intelligent Business Network" — not another CRM. Pronounceable in EN and AR (نيكسورا).
- **Category / tagline**: The Intelligent Business Network · **Connections. Intelligence. Opportunity.** · AR positioning: **الاتصال الذي يصنع الفرص** ("the connection that creates opportunities").
- **Brand promise**: Turn relationships into opportunities.
- **Positioning vs conventional CRM**: records-to-administrate → a network that actively surfaces opportunity (deterministic, explainable matching); data entry as a tax → capture-first (Quick Capture → Inbox → AI extraction → evidence); "trust me" fields → evidence-based verification (AI facts start UNVERIFIED); opaque scores → per-criterion reasons + missing info + next action; spreadsheets → Deal Room with an append-only ledger.
- **Personality**: intelligent, trustworthy, premium, modern, connected, human, international. Visual register: calm, precise, premium-minimal SaaS quality (Linear/Attio/Stripe as quality references — never copies).
- **Voice**: confident and precise; never hype. Say what the system did and what a human must still confirm. Explanations over scores. Privacy spoken plainly ("Only you can see this record", "AI confidence is not verification. A human must confirm."). Bilingual by design — Arabic is first-class, never a translated afterthought.
- **Validation status**: identity implemented and verified in the product; **partial brand research recorded below (2026-12-09); domain not secured, official register searches and attorney opinion outstanding**. EN/AR linguistic suitability assumed by informal review (native AR review recommended).

### Brand validation (2026-12-09)

Partial research. **Not legal advice.**

**Owner decision (2026-12-09, D66):** NEXORA stays the name for the private two-partner v1 deployment. A trademark attorney's clearance opinion and the official register searches listed below (USPTO TSDR, EUIPO, WIPO, UK IPO, SAIP) are required BEFORE any public launch or marketing under the name.

Method limits: domains could not be resolved directly from the research sandbox; no official trademark register (USPTO TSDR, EUIPO, WIPO, UK IPO, SAIP) could be queried. Findings come from search results and the Justia mirror of USPTO data.

**Domains**
- nexora.com — appears registered, live corporate site of a professional-technology distributor (https://www.nexora.com/). Owner not identified.
- nexora.ai / .io / .app / .sa / .co — UNKNOWN (not checked; needs WHOIS/RDAP and a registrar; .sa via SaudiNIC).
- Live look-alikes seen: nexoraai.co, nexoraai.agency, nexoraaitech.com (Dubai), nexoratech.info, nexoraledger.com, nexorasolution.us, nexoraautomations.com, nexora.co.ua.

**Existing users of the name in business software (search-result level)**
- Nexora AI Tech — UAE (Dubai) — AI automation, CRM integration — https://www.nexoraaitech.com/
- Nexora Ledger — Saudi Arabia — accounting/VAT/Zakat, business software — https://nexoraledger.com/
- Nexora (marketing automation) — Saudi / MENA — https://lucidityinsights.com/startups/nexora-17795
- Nexora AI Solutions — Ukraine — AI bots, CRM — https://nexora.co.ua/
- Nexora Solution — US — AI POS, CRM — https://nexorasolution.us/ai/
- Others: Nexora Technologies Corp. (Canada), Nexora Automations, Nexora Tech, Nexora Solutions LLC (US), Nexora Technologies (Cameroon), Nexora Global Tech (India), Nexora (fintech, North Macedonia).

**Trademarks**
Read on Justia (USPTO mirror), none in classes 9/35/42:
- NEXORA 99439627 — Twin State, Inc. — Class 1 — filed 2025-10-13
- NEXORA 99102720 — Juhui Gu — Class 6 — filed 2025-03-25
- NEXORA 98762332 — Guangzhou Lingshi E-commerce — Class 14 — filed 2024-09-21
Seen only in search summaries, status UNKNOWN (must be confirmed on USPTO TSDR):
- NEXORA 99203230 — Nexora Technologies LLC — Class 9 — filed May 2025 (one aggregator says dead)
- NEXORA 99132320 — GrowPath LLC — Class 42 — filed 2025-04-11 (one aggregator says dead)
- NEXORA LLC THE BUYING POINT 99156516 — Class 35 (reported active)
- Near-marks: NXORA 99195149 (9, 42), NEXIRA 99229121 (9, 42), NOXERA UK00004361724 (42).
EUIPO, WIPO Global Brand Database, UK IPO, SAIP (Saudi), GCC offices: NOT QUERIED.

**Risk read**
MEDIUM to HIGH conflict risk in software classes (9/35/42): exact-name commercial use for business software/CRM/AI by several firms, two in the Gulf (Dubai, Saudi); nexora.com held by an established company; two US filings in classes 9 and 42 with unconfirmed status.

**Remaining owner / attorney checks**
1. WHOIS/RDAP for candidate TLDs incl. .sa; secure a domain.
2. Official searches: USPTO (tmsearch.uspto.gov), EUIPO eSearch, WIPO branddb, UK IPO, SAIP, UAE and other GCC offices — classes 9, 35, 42 (and 38); phonetic variants (Nexorra, Nexura, Nixora, NXORA) and Arabic نيكسورا.
3. Confirm status of 99203230 and 99132320 on TSDR.
4. Saudi Ministry of Commerce commercial-registration name search; check the Saudi Nexora firms' rights.
5. Attorney clearance opinion; decide on a fallback name or distinctive modifier.

## 2. Identity

### Logo
- **Mark**: two nodes (left) converging through connector lines into one larger **opportunity node** (right) with an outgoing line — relationships converging into opportunity. One mark on the marketing site and in the app (`src/components/marketing/logo.tsx` re-uses `NexoraMark` from `src/components/nexora/logo.tsx`).
- **Colour**: the square is `--primary`, nodes and lines `--primary-foreground`, the opportunity node emerald-600 (`#059669`, the light `--beam-accent` value) in both themes. The mark therefore inverts with the theme — dark square in light mode, light square with dark nodes in dark mode (never a white square with white nodes). Measured: opportunity node vs square 4.7:1 (light) / 3.0:1 (dark).
- **Two cuts**: full (≥ 24px: sidebar h-7, sign-in h-11, loading h-12) and **compact** (`<NexoraMark compact />`, ≤ 20px: footer, favicon) with thicker lines (2.6 vs 1.8) and larger nodes so it reads at 16px.
- **Lockups** (wordmark set in IBM Plex Sans SemiBold, tracking 0.22em; Arabic «نيكسورا» in IBM Plex Sans Arabic SemiBold, mark on the reading-start side): `public/brand/nexora-lockup-{en,ar}-{light,dark}.svg` (glyphs outlined — no font dependency). Marks: `public/brand/nexora-mark[-compact]-{light,dark}.svg`.
- **Icons**: favicon `public/nexora-icon.svg` (compact, light) + `public/favicon.ico` (16/32/48); app icon `public/apple-touch-icon.png` (180, full-bleed square); social card `public/og.png` (1200×630, EN lockup + tagline + AR positioning line). All generated in-repo from the geometry above and the repo's own fonts (2026-12-09, #24).
- Never redraw, rotate, outline or recolour outside these tokens.

### Palette
The implemented palette is **monochrome stone/graphite with one emerald accent** (shadcn `radix-nova` / stone preset in `globals.css`). The earlier Electric Blue / Midnight Navy / Soft Teal palette is retired — no blue in the product (D57).

| Token | Light | Dark | Role |
|---|---|---|---|
| `--primary` | `#1c1917` (stone-900) | `#e6e8ea` | Primary buttons, active states, logo square |
| `--primary-foreground` | `#fafaf9` | `#16171a` | Text/icons on `--primary`; logo nodes |
| `--foreground` | `#0c0a09` | `#f5f7f9` | Body text |
| `--background` | `#ffffff` | `#090a0c` | App canvas |
| `--card` / `--popover` | `#ffffff` | `#131518` / slightly lighter | Surfaces (dark: 5-step graphite elevation ramp) |
| `--muted-foreground` | `#6e6661` | `#a0a3a8` | Secondary text |
| `--border` | `#e7e5e4` | graphite | Hairlines |
| `--beam-accent` | `#059669` (emerald-600) | `#34d399` (emerald-400) | The one accent: opportunity node, keyboard-selection ring, hero glow |

Supporting: `--destructive` / `--destructive-solid` (`#c2272a` light fill; D31); match tones `--match-strong` (emerald) / `--match-medium` (amber) / `--match-weak` (muted) for ScoreRing and confidence; Tailwind emerald/amber utilities for status dots and chips.

**Usage rules**: monochrome first — emphasis comes from weight, size and the primary fill, not hue. Emerald is rationed to "good / opportunity / verified" semantics and the brand mark; amber = caution; destructive red = destructive actions/errors only. Never small emerald text on light surfaces below AA — use a dot/border with `text-foreground`. **No raw hex in component code — colours enter via `globals.css` tokens** (D13); hex values above are the computed sRGB of the oklch tokens, for static assets only.

### Typography
| Script | Family | Notes |
|---|---|---|
| Latin / EN | **IBM Plex Sans** (`--font-sans`) | All UI + headings; self-hosted woff2 |
| Arabic | **IBM Plex Sans Arabic** (`--font-arabic`, 400–700) | Auto-applied for `html[dir="rtl"]` |
| Mono | **Geist Mono** (`--font-mono`) | Data/code contexts, refs, mono microcopy |

**No Inter anywhere** (the original Inter plan was replaced). `.font-tnum` (tabular numerals) is mandatory for money, counts, scores (`Money`, `StatTile`, `ScoreRing`). Sizes: view titles 15px semibold (Home is the one exception: its greeting is 28px semibold, owner-approved redesign); body 13–13.5px; captions 11–12.5px; stat numerals 26–30px; eyebrows 11px (see system).

### Do / Don't
**Do**: minimal layouts, generous whitespace, subtle 1px borders, small shadows; semantic badges consistently; show explanations wherever the system suggests; realistic Gulf business content in demos; check AR rendering + RTL for every new UI; Lucide icons only; 4px spacing rhythm.
**Don't**: AI clichés (brains, robots, handshakes, sparkles-as-logo); excessive gradients/glow (the brand is flat and precise — see the REVERTED D16 experiment); conventional-CRM aesthetics (dense gray tables, stock photos); copying Linear/Attio/Stripe identities; color as decoration; presenting AI output as confirmed fact.

## 3. System (implemented conventions)

### Tokens & radii
Semantic CSS custom properties in `globals.css` for `:root`/`.dark`, wired to Tailwind 4 via `@theme inline` (shadcn `radix-nova` preset, stone oklch base). Base `--radius: 0.625rem`; scale `sm = −4px`, `md = −2px`, `lg = base`, `xl = +4px`. Cards/inputs/buttons `rounded-lg`; pills/avatars `rounded-full`.

### Width system (single tier)
`PageContainer` (`shared.tsx`): `mx-auto w-full max-w-[1280px] p-4 md:p-6` — used by **all 9 views** (DOM-measured: uniform cap at 1920; narrowed 1440 → 1280 in D26 — calmer scan lines, every grid recipe intact). Documented inner reading columns: Settings body `max-w-3xl`; AI chat column `max-w-3xl`. There is intentionally **no** multi-tier width system.

**Sanctioned density tiers** (deliberate, not drift): section cards `p-4`; row-tier cards inside dense sections `p-3.5` (command-center rows, inbox rows, network rows, AI sources); sheet bodies `p-5`; Settings integrations grid `gap-3`, channel cards `p-4`. **Side-sheet widths**: the base `ui/sheet.tsx` default is a PLAIN `sm:max-w-sm` so caller-passed `sm:max-w-lg` (standard record sheets) and `sm:max-w-xl` (Deal Room ledger sheet) win via tailwind-merge — never re-qualify the default with `data-[side=*]:` (variant classes would pin every sheet to 384px).

### Shared component standards
- **ViewHeader** — every view's page header: eyebrow (lang-aware `Eyebrow` micro), title, sub, action slot. TopBar keeps only an sr-only heading.
- **Segmented** — radiogroup semantics with RTL-aware arrow keys for binary/ternary filters; `max-w-full overflow-x-auto` safe.
- **StatTile** — KPI tile; band standard `p-4`, `gap-3`; renders a div (not a focusable no-op) when static.
- **Channel identity** — one icon + label + tone system per channel (`shared.tsx`); one `relativeTime` helper; one `hueFromString`.
- **Badges** — ONE chip tier at 11px (semantic outline badges + all hand-rolled chips; `Chip` for non-semantic tags). Status (OPEN/ACTIVE/NEW primary; MATCHED/WON/SETTLED/PROCESSED/DONE/VERIFIED/ACCEPTED emerald; NEGOTIATION/SUGGESTED/REQUESTED/EXPECTED amber; LOST/DISPUTED/DECLINED destructive; ARCHIVED/UNVERIFIED/OUTDATED/NOTE/ADJUSTMENT muted; ledger types via the same dictionary), priority, visibility, origin. Self-translating via the store; audit verbs tone via shared `actionTone`. Only exemption: 9.5px inside circular/stacked elements (notification badge, avatar "+N" overflow). `kbd` keys are a distinct 10px pattern.
- **ScoreRing** — color by score (≥70 emerald / ≥45 amber (caution) / else muted), tabular numeral.

### Current spec — eight active standards (in implementation)
1. **Inner eyebrow tier**: one lang-aware recipe via shared `Eyebrow`/`eyebrowClass` — EN `text-[11px] font-medium uppercase tracking-[0.14em]`; AR `font-arabic text-[11.5px] font-semibold` (no case, no tracking). Includes `ViewHeader`, `SectionTitle.eyebrow`, `KV`, `FormSection` and every inline copy.
2. **Arabic numeral rule**: in AR mode every user-facing digit renders Arabic-Indic via a shared `localDigits` helper (money formatting already does).
3. **Money renders final values immediately** — no count-up animation on money (counts may animate). `Money` supports a `hero` variant (muted symbol ≥9px + amount at 1.5× the inherited size) used for all card/stat anchors; localization (ر.س/SAR + Arabic-Indic) is identical to the base variant.
4. **KPI StatTile band**: `p-4`, `gap-3` standard. Clickable KPI tiles get the affordance wrapper (cursor-pointer + `hover:border-primary/40 hover:bg-accent/40`) — `StatTile` itself stays static.
5. **Engine output is keys, not prose**: the matching engine (`matching.ts`) emits stable template keys + params (criteria, details, missing items, next actions); views localize at render time via `matching-i18n.ts` (`matchCriterionLabel` / `matchDetailText` / `matchActionText`) with category enums, currency codes (SAR→ر.س) and amounts localized per-param. Legacy persisted rows with pre-rendered English fall back to their stored strings until the next recompute.
6. **Dates are symmetric**: `relativeTime` renders past ("2 hours ago") AND future ("in 2 days" / "tomorrow" / «خلال ٥ أيام») — due dates are future-dated. Past rounds down, future rounds up (countdown semantics); >30d renders a short Gregorian date. `DueChip` (shared) is the one due-date chip — no view-local copies.
7. **Toasts can act**: `use-toast` passes Sonner `action: { label, onClick }` through — deep-link toasts (e.g. accepted match → "View" opens the opportunity) instead of prose instructions.
8. **`makeT` is reference-stable** (per-language cache in `i18n.ts`): effects may key on `t` without re-firing per render. Never return a fresh closure from a hook-shaped factory used in dependency arrays.

### Icon conventions
`RefreshCcw` = data refresh (sync, token re-provision); `RotateCcw` = action retry (ErrorState, regenerate). Link affordances use `Link2` (never `Link`) — matching `Unlink` for disconnects. Lucide only.

### States
Every list implements the trio from `shared.tsx`: `LoadingRows` (skeletons), `EmptyState` (dashed-border card, icon, title/sub/action; a view's empty state is ONE line of copy as `title` plus ONE `primary` action rendered by the component, #25), `ErrorState` (destructive card + Retry wired to the fetch). Success feedback via toasts.

### Layout
Desktop: shadcn `sidebar` (block `sidebar-07`, D74) — 232px open with brand header, grouped scrollable nav and user footer; collapses to a 48px icon rail with tooltips (topbar button, edge rail or Ctrl/⌘+B; open by default from `lg`, choice remembered); content column with sticky topbar `h-14`. Mobile (<md): a four-cell nav under the topbar — Home (the Command Center view), Inbox, Opportunities + one "More" menu holding the other six views (every view ≤ 2 taps, no horizontal strip). Sticky footer `h-10` with brand caption + Arabic tagline (`dir="rtl"`) + safe-area padding — the v1.0 chip and tagline are deliberate (deployment identity). Sign-in: full-screen scene, mark, tagline pair, partner chooser + access code.

### RTL rules
Logical properties only (`ms-/me-/ps-/pe-/start-/end-`, `text-start`); directional icons flip via `rtl:-scale-x-100` (semantic icons never flip); `dir="auto"` on mixed-direction content; Arabic dates Gregorian (`calendar: "gregory"`) at EVERY `Intl` date site. **Arabic typography rule: NEVER `uppercase`, `tracking-*` or `font-mono` on Arabic** (letter-spacing breaks ligatures; Arabic has no case) — eyebrows/KV labels/nav group labels switch to clean Arabic semibold via the shared `Eyebrow` recipe (implemented, not aspirational). Toasts mirror in RTL (Sonner `dir="rtl"` + `bottom-left`); the language toggle on the sign-in gate lets partners flip BEFORE login; first visit detects the browser language (`navigator.language` → AR when `ar-*`, persisted choice always wins) — the pre-paint `langBoot` scripts on `/` and `/app` use the same rule so direction never flashes.

### Motion & accessibility checklists
- Motion: transform/opacity only; `prefers-reduced-motion` forces near-zero durations globally (CSS clamp + framer-motion `reducedMotion="user"` + `motion-reduce:` utilities); reveals use `whileInView once: true`.
- A11y: ≥44px interactive targets on mobile-primary actions (match Accept/Dismiss, dialog primaries); compact `h-8/h-9` actions are sanctioned inside dense desktop rows where adjacent spacing prevents mis-taps; `aria-label` on all icon-only buttons/landmarks (including the icon-only nav rail at 768–1023px); keyboard via shadcn primitives; ⌘K palette; focus-visible rings (`ring-2` everywhere — never ring-3); headings in order; AA contrast (foreground on background, primary-foreground on primary; checked by axe in `tests/browser/a11y.spec.ts`); no auto-playing media.

### Marketing conventions (`src/components/marketing/`)
**Landing page sections (D74 amendment, 2026-12-18)**: Nav → Hero → Feature flow (`#product`) → How it works (`#how-it-works`) → Pricing (`#pricing`) → FAQ (`#faq`) → Final CTA (`#get-started`) → Footer. One filled button per viewport section, everything else outline/ghost; no glow, beams, dot patterns, gradients or trust-chip rows; product visuals copy the simplified app's row pattern. Older bullets below that mention dot grids, washes, orbs or "Illustrative" miniatures describe the retired design.
Same tokens as the product; monochrome + one accent rationed to verified states/pipeline; pure-CSS ambience (dot grids, gradient washes, drifting orbs) — zero raster assets; every "screenshot" is a real HTML/CSS miniature of a real UI state labeled **"Illustrative"**; JSON-LD mirrors visible FAQ content; no fabricated logos/testimonials/traction/pricing; bilingual copy deck (`copy.ts`) — zero invented strings; client language store with pre-paint `<html lang/dir>` script.

**Marketing editorial voice (deliberate divergence)**: the landing keeps a mono editorial eyebrow — EN `font-mono text-xs font-medium uppercase tracking-[0.22em]` (12px), AR clean semibold without tracking (same ligature rule). This is the brand's public voice and intentionally differs from the app's 11px eyebrow tier. Focus rings match the app: `focus-visible:ring-2`.
