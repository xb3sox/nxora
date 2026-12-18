# Redesign plan — ready blocks for structure, our own visuals

Status: **proposal, not approved, nothing built.** Review-only, like `design/samples/redesign-v2.html`.

## Idea

Use ready shadcn-compatible blocks for layout and structure (speed, proven patterns). Keep the visuals NEXORA's own (the node-path motif and the coded mini screens in the v2 sample), so the product does not look like a template.

## Rules this plan must keep

- `AGENTS.md` section 2: no second component library or CSS framework without an approved decision. Blocks are **copied into the repo as source** (shadcn registry), not installed as a runtime UI package. A decision entry in `docs/DECISIONS.md` is still written before the first block lands (R8).
- `AGENTS.md` R5: still exactly two pages, `/` and `/app`.
- `docs/DESIGN.md`: stone/graphite + one emerald accent, IBM Plex Sans / IBM Plex Sans Arabic, flat (no gradients or glow), Lucide icons only, no raw hex in components, no copying other products' identities.
- No feature, permission or money-logic change (R1–R3, R7). Agents never run `bun install`; any block that needs a new npm package is stopped and raised with the owner first.

## Where the v2 sample differs from `docs/DESIGN.md` (owner must decide each)

The sample is a style proposal. It does **not** match the current spec in these places, so "keeps the design spec" is only true for brand (colour, type family, flatness, icons). Each row is either approved as a replacement and written into `docs/DESIGN.md`, or the sample is changed to match.

| Topic | `docs/DESIGN.md` today | v2 sample | Proposed |
|---|---|---|---|
| Content width | one tier, `max-w-[1280px]` (D26) | 1200px frame | **Keep 1280** — the sample frame is only a mock-up frame |
| View title | 15px semibold | 28px greeting on Home | Owner decides: larger title on Home only, 15px elsewhere |
| Desktop nav | fixed sidebar `w-[232px]`, all 9 views | 84px icon+label rail, 6 views shown | **Decided (owner): shadcn `sidebar-07`** — wide grouped sidebar that collapses to an icon rail with one click. All 9 views stay reachable in both states. |
| Phone nav | 3 views + "More" holding the other six | 4 tabs, no "More" | **Keep "More"** — the sample is wrong here; no view may become unreachable |
| Buttons / radius | `--radius` 0.625rem | same | No change |

Until the owner decides, the existing conventions hold.

## Libraries (checked 2026-12-16 on each project's GitHub page)

| Library | Use for | Licence shown | Notes from the check |
|---|---|---|---|
| shadcn/ui (`shadcn-ui/ui`) | App frame: sidebar, dashboard, forms, empty states | MIT | Already our base (`components.json`: style `radix-nova`, `rtl: true`). |
| Tailark (`tailark/blocks`) | Landing page sections: hero, features, pricing, FAQ, footer | MIT | Installed from its registry (`@tailark-oss/...`). README shows no paid tier. |
| Kibo UI (`shadcnblocks/kibo`) | Larger pieces, e.g. a deals board (optional) | MIT | Repo now lives under `shadcnblocks`. "Free and open source". |
| Magic UI (`magicuidesign/magicui`) | Small motion only: number counter | MIT | |
| ReUI (`keenthemes/reui`) | Extra app blocks if the above lack one | MIT | Has a paid Pro tier for some blocks. Free ones only unless the owner buys. |
| Origin UI → coss ui (`cosscom/ui`) | Inputs (money, phone, tags) | MIT | **Changed:** Origin UI is now a "legacy snapshot" with limited maintenance inside coss ui. Lower priority; check each piece. |

**Not verified:** the full text of each LICENSE file; whether each individual block is free; which primitives coss ui builds on (if not Radix, it does not fit our `radix-nova` setup); RTL support — **none of the six READMEs mentions RTL**, so every third-party block needs manual RTL work and an Arabic check.

## How each block is brought in

1. Check the block's licence and that it is in the free tier. Record source and licence in the PR.
2. Add it through the shadcn registry into `src/components/` so it is our code. Stop if it needs a new dependency.
3. Re-skin to `globals.css` tokens: remove raw colours, gradients, non-Lucide icons, non-Plex fonts.
4. Convert physical spacing/position classes to logical ones; check Arabic by eye.
5. Wire to the existing data and components; delete what the block replaces.
6. Per PR: `bun run lint`, `bunx tsc --noEmit`, `bun run test`, plus `test:e2e` / `test:browser` for UI changes; screenshots EN/AR × light/dark × 390/1440; axe scan; clean console; Codex review.

## Order (one small PR each)

1. Decision entry in `docs/DECISIONS.md` **and** the approved rows above written into `docs/DESIGN.md` (the acceptance standard for every later PR), plus tokens. No visual library yet.
2. **Done (D74)** — App frame: shadcn `sidebar-07` block (ui `sidebar` only; sample team switcher, projects group and breadcrumb dropped) replaces the hand-made shell in `src/components/nexora/app-shell.tsx`. All 9 views stay reachable on desktop and phone.
3. **Done** — Home (`views/command-center.tsx`) to the v2 sample layout.
4. **Done** — Requests, Deals, Follow-ups, People, Inbox, Channels, Nexora AI, Settings simplified (D74 amendments).
5. **Done** — Landing page (`src/components/marketing/`): 11 sections to 7, own feature flow; no third-party blocks were used.

## Risks

- Template look: blocks used unchanged look generic. Mitigation: step 3 re-skin and our own visuals.
- RTL regressions from third-party blocks. Mitigation: step 4 and Arabic screenshots on every PR.
- Dependency creep. Mitigation: copy-in only; stop on any new package.
- Large files: `app-shell.tsx` (~1,475 lines) and the views are big; replacing structure risks behaviour changes. Mitigation: one screen per PR, existing tests green, no behaviour change in the same PR.
