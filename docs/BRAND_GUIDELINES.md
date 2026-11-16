# NEXORA — Brand Guidelines

How the NEXORA identity is applied in the product. Strategy rationale: [BRAND_STRATEGY.md](BRAND_STRATEGY.md). Implementation tokens: [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).

## Color Palette

| Token | Hex | Role |
|---|---|---|
| Midnight Navy | `#101B2D` | Primary text on light surfaces; foreground; brand depth (`--foreground`, `--navy`); dark-mode base family (`#0c1422` background, `#131f33` cards) |
| Electric Blue | `#386BFF` | Primary action color: buttons, links, active nav, focus rings (`--primary`, `--ring`); logo background. Dark mode brightens to `#5C86FF` |
| Soft Teal | `#36B7A0` | Positive states (VERIFIED, MATCHED, WON, DONE, PROCESSED), secondary accent, chart 2 (`--teal`). Dark mode `#45C7B1` |
| Cloud | `#F4F6FA` | App background on light theme (`--background`); neutral canvas |
| White | `#FFFFFF` | Cards, popover, sidebar surfaces on light theme (`--card`, `--popover`, `--sidebar`); mark fill |
| Slate | `#64748B` | Muted/secondary text (`--muted-foreground`); dark mode `#8FA1BB` |

Supporting tokens: destructive `#D64545` (light) / `#E26363` (dark); warning amber `#F0A13C` (HIGH/NEGOTIATION/SUGGESTED badges); accent teal wash `#E9F7F4`/`#14312D`; charts 1–5 (`#386BFF`, `#36B7A0`, `#F0A13C`, `#8B5CF6`, `#E2637C`).

Usage rules:

- Electric Blue is the only action color. Do not introduce competing accent hues for interactive elements.
- Teal is reserved for "good/verified/settled" semantics, not decoration.
- Amber communicates caution states; destructive red only for destructive actions and errors.
- Restrained color overall: surfaces are Cloud/White (light) or navy family (dark); color appears in actions, badges, data highlights.

## Typography

| Script | Family | Notes |
|---|---|---|
| English / Latin | **Inter** (`--font-inter`) | UI and headings; feature settings `cv11`, `ss01` |
| Arabic | **IBM Plex Sans Arabic** (`--font-ibm-plex-arabic`, weights 400–700) | Applied for `[dir="rtl"]` (weights 400/500/600/700 loaded) |
| Mono | Geist Mono (`--font-geist-mono`) | Available for code/data contexts |

- **Tabular numerals for all financial and analytical data** via the `.font-tnum` utility (`font-variant-numeric: tabular-nums`) — used by the `Money` component, stat tiles, score rings and counters so digits align in columns.
- Type scale is tight and consistent: headings 15px semibold in views, body 13–13.5px, captions 11–12.5px, large stat numerals 26px. Avoid introducing ad-hoc sizes.

## Logo

- **Mark**: geometric symbol of three nodes (two left, one right) converging through connector lines into one larger node with an outgoing line — interconnected relationships converging into opportunity. Encoded in `src/components/nexora/logo.tsx` (`NexoraMark`, rounded Electric Blue square, white nodes/lines) and as the standalone favicon/mobile icon `public/nexora-icon.svg`.
- Placement: sidebar brand header, sign-in screen (h-14 w-14), favicon.
- Sizes: keep the SVG scalable; use h-7 w-7 default, h-11/h-14 for hero contexts. Never redraw, rotate, outline, or recolor the mark outside palette tokens.
- The mark ships one variant; light/dark themes work because the mark uses Electric Blue + white, which pass contrast on both surface families. Wordmark lockups (horizontal/stacked, AR/EN) are rendered typographically in the UI (e.g. "NEXORA" caption with Arabic positioning line under the sign-in mark).

## Do / Don't

**Do**

- Keep layouts minimal, generous whitespace, subtle 1px borders, small shadows.
- Use badges with semantic color mapping (status, priority, visibility, origin) consistently.
- Show explanations (reasons, missing info, next action) wherever the system makes a suggestion.
- Write realistic Gulf business content in demos and screenshots.
- Respect both scripts: always check Arabic rendering and RTL layout for new UI.
- Use Lucide icons only; consistent 4px-ish spacing rhythm; radius 0.55rem scale.

**Don't**

- No generic AI clichés: no brains, robots, handshakes, sparkles-as-logo, circuit-brain imagery.
- No excessive gradients or glow; the brand is flat and precise.
- No conventional CRM aesthetics: dense gray tables, aggressive pipelines, corporate stock-photo feel.
- Don't copy Linear/Attio/Stripe/Apple identities; they are quality references only.
- Don't use color to decorate — color carries meaning (action, state, warning).
- Don't present AI output as confirmed fact in copy; maintain the "suggestion, not fact" voice.
