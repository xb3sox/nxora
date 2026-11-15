# NEXORA — Design System

Implemented conventions in the actual code (`src/app/globals.css`, `src/components/nexora/*`, shadcn/ui "new-york" style per `components.json`). Brand rules: [BRAND_GUIDELINES.md](BRAND_GUIDELINES.md).

## Design Tokens

All tokens are CSS custom properties defined for `:root` (light) and `.dark` in `src/app/globals.css`, wired to Tailwind 4 via `@theme inline`. Key values:

| Token | Light | Dark |
|---|---|---|
| `--background` | `#F4F6FA` (Cloud) | `#0C1422` |
| `--foreground` | `#101B2D` (Midnight Navy) | `#E7ECF5` |
| `--card` / `--card-foreground` | `#FFFFFF` / navy | `#131F33` / `#E7ECF5` |
| `--popover` | `#FFFFFF` | `#16233A` |
| `--primary` / `--primary-foreground` | `#386BFF` / white | `#5C86FF` / `#0C1422` |
| `--secondary` / `--muted` | `#EEF1F7` | `#1B2A44` |
| `--muted-foreground` | `#64748B` (Slate) | `#8FA1BB` |
| `--accent` / `--accent-foreground` | `#E9F7F4` / `#1D7A6B` | `#14312D` / `#5FD0BD` |
| `--teal` | `#36B7A0` | `#45C7B1` |
| `--navy` | `#101B2D` | `#0A111E` |
| `--destructive` | `#D64545` | `#E26363` |
| `--border` / `--input` | `#E3E8EF` / `#DFE4EC` | `rgba(148,163,184,.16)` / `.22` |
| `--ring` | `#386BFF` | `#5C86FF` |
| `--chart-1..5` | `#386BFF #36B7A0 #F0A13C #8B5CF6 #E2637C` | brightened variants |
| Sidebar tokens | white bg, `#33475E` text, blue primary | navy bg, `#B6C2D6` text |

## Radii

Base `--radius: 0.55rem`; scale derives from it: `radius-sm = -4px`, `radius-md = -2px`, `radius-lg = base`, `radius-xl = +4px`. Use rounded-lg for cards/inputs/buttons, rounded-full only for pills/avatars/scrollbars.

## Spacing Conventions

- Card padding: `p-4` (compact tiles) / `p-6` (feature cards).
- Gaps: `gap-3` inside item clusters, `gap-4` between related blocks, `gap-5` between sections.
- Section rhythm: `space-y-2.5` for stacked rows; view headers use `SectionTitle` with `mt-0.5` subtitle.
- Keep to the 4px grid; avoid one-off margins.

## Typography Conventions

- Inter for LTR; `html[dir="rtl"] body` switches to IBM Plex Sans Arabic first (fallback Inter).
- `.font-tnum` (tabular numerals) is mandatory for money, counts, scores: `Money` component, `StatTile`, `ScoreRing`, notification counts.
- Sizes: view titles 15px semibold; body 13–13.5px; labels/captions 11–12.5px; stat values 26px semibold; uppercase micro-labels via `KV` component.

## Component Conventions

- **Base library**: shadcn/ui "new-york", Lucide icons, `cn()` from `src/lib/utils.ts`.
- **Badges** (`src/components/nexora/shared.tsx`): semantic outline badges at 11px —
  - Status: OPEN/ACTIVE/NEW (blue), MATCHED/WON/SETTLED/PROCESSED/DONE/VERIFIED (teal), NEGOTIATION/SUGGESTED (amber), LOST/DISPUTED (destructive), ARCHIVED/UNVERIFIED/OUTDATED (muted).
  - Priority: URGENT (red), HIGH (amber), MEDIUM (blue), LOW (muted).
  - VisibilityBadge: PRIVATE muted vs SHARED blue with i18n label.
  - OriginBadge: AI_EXTRACTED violet vs USER_PROVIDED muted.
- **ScoreRing**: SVG progress ring, color by score (≥70 teal, ≥45 blue, else gray), tabular numeral centered.
- **UserAvatar**: initials on deterministic HSL from `User.hue`.
- **StatTile**: clickable card stat with hover affordance; used across Command Center.
- **KV**: label/value rows with uppercase micro-labels.

## States

Every list view implements the trio from `shared.tsx`:

- **Loading**: `LoadingRows` — skeleton rows (h-14, rounded-lg, opacity falloff).
- **Empty**: `EmptyState` — dashed-border card (`border-dashed border-border bg-card/50`), inbox icon in muted circle, title + sub + optional action.
- **Error**: `ErrorState` — destructive-tinted card, alert icon, message, Retry button wired to the fetch.
- Success feedback uses the toast system (`use-toast` + Toaster in layout).

## Layout Rules

- **Desktop**: left sidebar fixed `w-[232px]` (`hidden md:flex`), brand header `h-14`, scrollable nav with `aria-label="Main navigation"`; content column with sticky topbar `h-14` (`sticky top-0 z-20`).
- **Mobile (md:hidden)**: horizontal pill navigation under a `border-b` bar — rounded-full px-3 py-1.5 pills, horizontally scrollable (`nexora-scroll`).
- **Sticky footer**: `mt-auto border-t bg-card`, height h-10, `pb-[env(safe-area-inset-bottom)]` for iOS safety; contains brand caption and Arabic tagline (dir="rtl").
- Sign-in is a full-screen navy scene with the mark, tagline pair and partner chooser.
- Dialogs/sheets: Quick Capture and search palette use shadcn Dialog/Command; dialogs receive `dir={langMeta[lang].dir}`.

## RTL Support

- Language switch sets `document.documentElement.dir/lang` (app shell effect); default document is `lang="en" dir="ltr"` with `suppressHydrationWarning`.
- Font switch is automatic via `html[dir="rtl"] body` rule in globals.css.
- Layout uses **logical properties** throughout: `ms-/me-/ps-/pe-`, `start-/end-` utilities (e.g. `border-e`, `-end-0.5`), flex/grid auto-flipping — no `left/right` hardcoding in new components.
- Arabic strings come from the single dictionary (`src/lib/i18n.ts`); mixed content respects per-node `dir` where needed (Arabic tagline pinned `dir="rtl"`).

## Accessibility

- Interactive targets: nav pills, buttons and icon buttons sized ≥ 44px effective (h-8 controls sit in ≥44px rows; pills py-1.5 with padding).
- `aria-label` on all icon-only buttons and landmark regions (search, notifications, theme, profile, main, navigation).
- Keyboard: full keyboard navigation via shadcn primitives; Cmd/Ctrl+K opens the global palette; Escape closes dialogs; focus-visible rings (`outline-ring/50` global rule).
- Motion: `prefers-reduced-motion: reduce` forces near-zero animation/transition durations globally.
- Color contrast: navy on Cloud and white on blue/teal pass AA for UI text; muted text reserved for secondary info.

## Theming

- `next-themes` with `attribute="class"`, default light, system disabled, `disableTransitionOnChange`.
- Dark mode is a first-class palette (navy family), not an inverted filter; the `.dark` class variant is declared with `@custom-variant dark`.
- Preferences persist via Zustand (`nexora-prefs`: lang, theme, view).

## Custom Utilities

- `.font-tnum` — tabular numerals (see Typography).
- `.nexora-scroll` — thin 6px themed scrollbar (Firefox `scrollbar-width` + WebKit styles).
