# NEXORA — Brand, Identity & Design System

The single design source of truth: why the brand is what it is, how the identity is applied, and the implemented system conventions. History of the reverted expressive identity (D16) is in [DECISIONS.md](DECISIONS.md).

## 1. Brand

- **Name**: NEXORA — *nexus* (the connection point) + *-ora* (evokes *aura*/*nova* — opportunity emerging). Abstract and suggestive, not descriptive: positions NEXORA as a category creator — "The Intelligent Business Network" — not another CRM. Pronounceable in EN and AR (نيكسورا).
- **Category / tagline**: The Intelligent Business Network · **Connections. Intelligence. Opportunity.** · AR positioning: **الاتصال الذي يصنع الفرص** ("the connection that creates opportunities").
- **Brand promise**: Turn relationships into opportunities.
- **Positioning vs conventional CRM**: records-to-administrate → a network that actively surfaces opportunity (deterministic, explainable matching); data entry as a tax → capture-first (Quick Capture → Inbox → AI extraction → evidence); "trust me" fields → evidence-based verification (AI facts start UNVERIFIED); opaque scores → per-criterion reasons + missing info + next action; spreadsheets → Deal Room with an append-only ledger.
- **Personality**: intelligent, trustworthy, premium, modern, connected, human, international. Visual register: calm, precise, premium-minimal SaaS quality (Linear/Attio/Stripe as quality references — never copies).
- **Voice**: confident and precise; never hype. Say what the system did and what a human must still confirm. Explanations over scores. Privacy spoken plainly ("Only you can see this record", "AI confidence is not verification. A human must confirm."). Bilingual by design — Arabic is first-class, never a translated afterthought.
- **Validation status**: identity implemented and verified in the product; **domain availability + trademark search NOT performed — pending human action**. EN/AR linguistic suitability assumed by informal review (native AR review recommended).

## 2. Identity

### Logo
- **Mark**: three nodes (two left, one right) converging through connector lines into one larger node with an outgoing line — interconnected relationships converging into opportunity. Encoded in `src/components/nexora/logo.tsx` (`NexoraMark`, rounded Electric Blue square, white nodes/lines); standalone icon `public/nexora-icon.svg`.
- Placement: sidebar brand header, sign-in screen (h-14 w-14), favicon. Sizes h-7 default, h-11/h-14 hero. Never redraw, rotate, outline or recolor outside palette tokens. One variant; wordmarks render typographically.

### Palette
| Token | Light | Dark | Role |
|---|---|---|---|
| Midnight Navy (`--foreground`, `--navy`) | `#101B2D` | `#0A111E` | Primary text; brand depth; dark-mode base family (`#0C1422` bg, `#131F33` cards) |
| Electric Blue (`--primary`, `--ring`) | `#386BFF` | `#5C86FF` | The only action color: buttons, links, active nav, focus rings, logo fill |
| Soft Teal (`--teal`) | `#36B7A0` | `#45C7B1` | Positive states (VERIFIED, MATCHED, WON, DONE, PROCESSED); secondary accent |
| Cloud (`--background`) | `#F4F6FA` | `#0C1422` | App canvas |
| White (`--card`, `--popover`) | `#FFFFFF` | `#131F33` | Surfaces |
| Slate (`--muted-foreground`) | `#64748B` | `#8FA1BB` | Secondary text |

Supporting: destructive `#D64545`/`#E26363`; amber `#F0A13C` (caution: HIGH, NEGOTIATION, SUGGESTED); violet `#8B5CF6` (AI_EXTRACTED); charts 1–5 (blue, teal, amber, violet, rose); auto-swapping tint-text tokens (`text-teal-strong` etc.); match tone vars `--match-strong/-medium/-weak`.

**Usage rules**: Electric Blue is the only interactive accent — no competing hues. Teal is reserved for "good/verified/settled" semantics, never decoration (and never small teal text on light surfaces — ~2.4:1 contrast; use a teal dot/border with `text-foreground`). Amber = caution; destructive red = destructive actions/errors only. **No raw hex in component code — colors enter via `globals.css` tokens** (D13).

### Typography
| Script | Family | Notes |
|---|---|---|
| Latin / EN | **IBM Plex Sans** (`--font-sans`) | All UI + headings; self-hosted woff2 |
| Arabic | **IBM Plex Sans Arabic** (`--font-arabic`, 400–700) | Auto-applied for `html[dir="rtl"]` |
| Mono | **Geist Mono** (`--font-mono`) | Data/code contexts, refs, mono microcopy |

**No Inter anywhere** (the original Inter plan was replaced). `.font-tnum` (tabular numerals) is mandatory for money, counts, scores (`Money`, `StatTile`, `ScoreRing`). Sizes: view titles 15px semibold; body 13–13.5px; captions 11–12.5px; stat numerals 26–30px; eyebrows 11px (see system).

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
- **Badges** — ONE chip tier at 11px (semantic outline badges + all hand-rolled chips; `Chip` for non-semantic tags). Status (OPEN/ACTIVE/NEW blue; MATCHED/WON/SETTLED/PROCESSED/DONE/VERIFIED/ACCEPTED teal; NEGOTIATION/SUGGESTED/REQUESTED/EXPECTED amber; LOST/DISPUTED/DECLINED destructive; ARCHIVED/UNVERIFIED/OUTDATED/NOTE/ADJUSTMENT muted; ledger types via the same dictionary), priority, visibility, origin. Self-translating via the store; audit verbs tone via shared `actionTone`. Only exemption: 9.5px inside circular/stacked elements (notification badge, avatar "+N" overflow). `kbd` keys are a distinct 10px pattern.
- **ScoreRing** — color by score (≥70 teal / ≥45 amber (caution) / else muted), tabular numeral.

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
Every list implements the trio from `shared.tsx`: `LoadingRows` (skeletons), `EmptyState` (dashed-border card, icon, title/sub/action), `ErrorState` (destructive card + Retry wired to the fetch). Success feedback via toasts.

### Layout
Desktop: fixed sidebar `w-[232px]`, brand header + scrollable nav; content column with sticky topbar `h-14`. Mobile (<md): a four-cell nav under the topbar — Command Center, Inbox, Opportunities + one "More" menu holding the other six views (every view ≤ 2 taps, no horizontal strip). Sticky footer `h-10` with brand caption + Arabic tagline (`dir="rtl"`) + safe-area padding — the v1.0 chip and tagline are deliberate (deployment identity). Sign-in: full-screen navy scene, mark, tagline pair, partner chooser + access code.

### RTL rules
Logical properties only (`ms-/me-/ps-/pe-/start-/end-`, `text-start`); directional icons flip via `rtl:-scale-x-100` (semantic icons never flip); `dir="auto"` on mixed-direction content; Arabic dates Gregorian (`calendar: "gregory"`) at EVERY `Intl` date site. **Arabic typography rule: NEVER `uppercase`, `tracking-*` or `font-mono` on Arabic** (letter-spacing breaks ligatures; Arabic has no case) — eyebrows/KV labels/nav group labels switch to clean Arabic semibold via the shared `Eyebrow` recipe (implemented, not aspirational). Toasts mirror in RTL (Sonner `dir="rtl"` + `bottom-left`); the language toggle on the sign-in gate lets partners flip BEFORE login; first visit detects the browser language (`navigator.language` → AR when `ar-*`, persisted choice always wins) — the pre-paint `langBoot` scripts on `/` and `/app` use the same rule so direction never flashes.

### Motion & accessibility checklists
- Motion: transform/opacity only; `prefers-reduced-motion` forces near-zero durations globally (CSS clamp + framer-motion `reducedMotion="user"` + `motion-reduce:` utilities); reveals use `whileInView once: true`.
- A11y: ≥44px interactive targets on mobile-primary actions (match Accept/Dismiss, dialog primaries); compact `h-8/h-9` actions are sanctioned inside dense desktop rows where adjacent spacing prevents mis-taps; `aria-label` on all icon-only buttons/landmarks (including the icon-only nav rail at 768–1023px); keyboard via shadcn primitives; ⌘K palette; focus-visible rings (`ring-2` everywhere — never ring-3); headings in order; AA contrast (navy-on-cloud, white-on-blue/teal); no auto-playing media.

### Marketing conventions (`src/components/marketing/`)
Same tokens as the product; monochrome + one accent rationed to verified states/pipeline; pure-CSS ambience (dot grids, gradient washes, drifting orbs) — zero raster assets; every "screenshot" is a real HTML/CSS miniature of a real UI state labeled **"Illustrative"**; JSON-LD mirrors visible FAQ content; no fabricated logos/testimonials/traction/pricing; bilingual copy deck (`copy.ts`) — zero invented strings; client language store with pre-paint `<html lang/dir>` script.

**Marketing editorial voice (deliberate divergence)**: the landing keeps a mono editorial eyebrow — EN `font-mono text-xs font-medium uppercase tracking-[0.22em]` (12px), AR clean semibold without tracking (same ligature rule). This is the brand's public voice and intentionally differs from the app's 11px eyebrow tier. Focus rings match the app: `focus-visible:ring-2`.
