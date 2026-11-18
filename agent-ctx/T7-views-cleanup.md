# Task T7 — Views cleanup pass (work record)

Agent: T7 (senior full-stack engineer)
Scope: ONLY the five view files — deal-room.tsx, settings.tsx, connections.tsx, action-center.tsx, network.tsx. No other file touched (verified via git status; all other modified files in the tree belong to the parallel agents).

Foundation integrated with (read-only): store.ts `focus`/`clearFocus` + ViewKey set (no "connections"/"evidence" keys), shared.tsx `ViewHeader`/`Segmented`/`StatTile`/`relativeTime`/`hueFromString`/label maps, i18n makeT (keys used: channelsSection, channelsSub, actionCenter→"Follow-ups", network→"People", dealRoom→"Deals", automationNote, etc. — i18n.ts NOT edited).

## Changes per requirement

### deal-room.tsx
- **A — Split validation**: SplitDialog now computes `unassigned = max(0, 100 − total)` and renders a live amber "Unassigned: X%" row (`aria-live="polite"`) whenever total < 100; partial saves (0 < total ≤ 100) are allowed and the save toast names the remainder ("… (75% · Unassigned 25%)"); total > 100 keeps the red total plus a new explicit `role="alert"` inline error (local bilingual `splitOverLimit`); save disabled when `total > 100 || total <= 0`. Local bilingual `unassigned` = "Unassigned" / "غير مُخصَّصة".
- **B — Consume focus**: new effect — when `store.focus?.kind === "deal"` and the list finished loading, `clearFocus()` first (unknown/dead ids never linger), then if the deal exists in the list, `openDeal(deal)` (same path as a card click: sheet + detail fetch). Runs after the initial load so a focus set before mount still lands; error state also consumes silently.
- **C — Ledger jargon**: footer label `netPosted`("Net posted") → `netReceived`("Net received" / "صافي المُستلَم"); explanatory sub-line unchanged (renamed key `netReceivedHint`, same copy).
- **D — PAYMENT tone**: LEDGER_TONES.PAYMENT chip `bg-primary/10 text-primary dark:text-[#7d9dff] border-primary/25` → full sky treatment `bg-sky-600/10 text-sky-700 dark:text-sky-400 border-sky-600/25` (matches the shared.tsx TELEGRAM channel spec; a literal class swap would have left conflicting text-color classes in light mode).
- **E — ViewHeader**: hand-rolled eyebrow/h1/sub + button → shared `ViewHeader` (eyebrow "Deal portfolio", title t("dealRoom"), sub = bandHint, action = New deal). Settlement tiles + hairline kept verbatim, moved out of the old `<header>` wrapper. Dead `L.headerEyebrow` ("Commission ledger") key removed (was unused).
- **F — Calm CountUp**: HeroMoney's CountUp now passes `immediate` (motion-primitives supports it) so per-card money doesn't spring on mount; detail sheet statement figures were already static (StatementMoney), band tiles keep their deliberate count animation (mirrors StatTile).

### settings.tsx
- **G**: "Switch partner" section removed entirely (buttons + POST /api/session + setSession + refresh dispatch). Profile card (avatar/name/email/copy/title) intact. Now-unused bindings dropped: `partners`, `setSession`, SettingsView `toast`, lucide `User`.
- **H**: curl/webhook "recipe" code block removed (const + `<pre>` + its copy button). Kept: webhook URL (masked) + copy, ingestion token reveal/rotate (AlertDialog confirm), and the one-line `t("automationNote")` automation hint.
- **I**: integrations grid keeps the six honest channel cards; added a pointer row under the grid — local bilingual hint "Live WhatsApp and Telegram channels are linked and managed in Channels." + outline button labeled `t("channelsSection")` → `setView("channels")` (RTL-mirrored arrow). No stale "connections" references remain (none navigated before; the new CTA is the single, correctly-named path).
- **J**: header → shared `ViewHeader` (eyebrow "Workspace", title t("settings"), sub = settingsSub).
- **K**: `AuditEntry.meta` typed `meta?: unknown` with a redaction comment (server now redacts meta; display never rendered it, so no other change). Section renders as before.

### connections.tsx (Channels view)
- **L**: header → `ViewHeader` with title `t("channelsSection")` ("Channels") and sub `t("channelsSub")`; old "Live channels" eyebrow/h1 block removed; `connectionEyebrow` const deleted; Refresh button kept as the header action.
- **M**: "How ingestion works" 3-step explainer wrapped in a native `<details>` (collapsed by default, no `open` attr) with a styled `<summary>` (uppercase micro-header + hairline + ChevronDown `group-open:rotate-180`, `list-none` + hidden webkit marker, focus-visible ring, keyboard-operable natively). Summary label = local bilingual `HOW_INGESTION` (previously an inline ternary).
- **N**: SourcesCard initial load changed from `load(true)` (forced `?sync=1` network sync on every visit) to `load(false)`; sync only via the "Sync chats" button and the empty-state action (both user-initiated).
- **O**: watched-row subtitle no longer repeats the mode ("last message … · All messages"); name + GROUP/DM badge stay, mode lives only in the Select. Dead `modeLabel` map removed.
- **P**: sources list container's hand-rolled `[&::-webkit-scrollbar]*` arbitrary classes → `nexora-scroll`.
- **Q**: both `dark:text-[#7d9dff]` occurrences → sky tokens: Telegram DM badge `border-sky-600/25 bg-sky-600/10 text-sky-700 dark:text-sky-400`; Telegram card icon chip `bg-sky-600/10 text-sky-700 dark:text-sky-400 ring-sky-600/25` (consistent light+dark sky accent, matches shared channel spec).

### action-center.tsx (Follow-ups view)
- **R**: header → `ViewHeader` (eyebrow "Tasks & follow-ups", title t("actionCenter") = "Follow-ups", sub t("followUps"), action = New task).
- **S**: hidden QA artifact `<span className="hidden" data-user={user?.id} />` removed along with the `user` store binding used only for it.
- **T**: completion ring hexes `"#d97706" : "#059669"` → `"var(--match-medium)" : "var(--match-strong)"` (CSS vars defined in globals.css for light+dark; same emerald/amber semantics as ScoreRing).

### network.tsx (People view)
- **U**: local art-directed ViewHeader component deleted; page now uses the shared `ViewHeader` (eyebrow "Relationship graph", title t("network") = "People", sub t("networkSub"), action = Add contact).
- **V**: dead `introMessage` state removed; introductions POST no longer sends `message`; the `setIntroMessage("")` reset removed.
- **W**: dead `language: "EN"` removed from NewContactDialog form state, submission payload and reset (API defaults it).
- **X**: dead comment "Art-directed page header — editorial serif title ()" removed together with the local header component.
- Bonus (same spirit, noted as deviation): NewContactDialog's unused `user` binding dropped from its `useNexora()` destructure.

## Design-rule audit on touched code
- No raw hex introduced; remaining hexes in these five files are now zero (grep-verified). Sky/emerald/amber/destructive semantic classes only; no blue/indigo primary.
- New text sizes used: 11, 11.5, 12 px — all from the allowed set.
- All functionality preserved: channel linking (QR/pairing/token), socket live updates + polling fallbacks, ledger/splits/audit/tasks/contacts/intro flows untouched beyond the listed cleanups.
- Accessibility kept: native `<details>`/`<summary>` (keyboard + focus ring), `role="alert"` for the over-100 error, `aria-live` on the unassigned remainder, aria-labels unchanged.

## Verification
- `bunx tsc --noEmit` → exit 0, zero errors repo-wide.
- `bun run lint` → exit 0. Only remaining warning is an unused eslint-disable in `src/components/nexora/views/inbox.tsx` (owned by a parallel agent — not touched).
- Per-file `bunx eslint` on all five files → clean.
- dev.log: no new errors (dev server on :3000 is currently stopped by the system; connector service :3031 healthy; typecheck+lint cover compile validity).
- git status: only the five owned files changed by this agent.

## Deviations / judgment calls (flagged for the orchestrator)
1. **D & Q (sky classes)**: applied the full sky trio (bg/border/text) instead of a literal single-class swap, because the old light-mode `text-primary` + new `dark:text-sky-400` would leave two competing text colors in light mode; the chosen treatment matches the established TELEGRAM channel spec in shared.tsx.
2. **A (save gating)**: total ≤ 0 also disables save (spec says allow saving when "0 < total ≤ 100"); an all-zero split was previously savable.
3. **F**: band-tile count CountUps keep their animation (only the per-card money was calmed, per the brief; tiles mirror StatTile behavior used across the app).
4. **settings I**: implemented as a hint row + `setView("channels")` CTA under the grid (there was no pre-existing navigation to relabel).
5. **network**: removed the unused `user` destructure in NewContactDialog (dead binding in a function I was already editing).
