# Task J-REMAINING — Remaining UX fixes (ai / network / connections / settings)

Agent: senior full-stack engineer (task J-REMAINING)
Scope: ONLY the four files — `src/components/nexora/views/ai.tsx`, `network.tsx`, `connections.tsx`, `settings.tsx`.
Verified via `git status`: action-center.tsx / deal-room.tsx / app-shell.tsx were NOT touched by this agent (their modifications belong to the lead / parallel agents).

Read-only context used: `../shared.tsx` (ViewHeader/Segmented/StatTile/relativeTime/hueFromString/statusLabels), `@/lib/i18n` makeT (no edits), `@/lib/api-client`, `src/app/api/ai/route.ts` + `src/lib/audit.ts` (to enumerate the real audit action enums).

## ai.tsx (UX-007, UX-008)

- **A — Error turns**: `Turn` extended with `isError?: boolean` (local type only; no API change). The catch branch now stores `{role:"assistant", content, isError:true}`. Error turns render as a destructive box (`border-destructive/25 bg-destructive/[0.05]`, AlertTriangle icon, `role="alert"`, `dir="auto"`) — no AiTile, no assistant bubble styling. The LAST error turn carries a Retry button (outline, destructive-tinted, `t("retry")`, disabled while busy). `send()` was refactored into `submit(message, base)` + thin `send()`; `retry(errorIndex)` validates that `history[errorIndex-1]` is the user turn, drops the error turn + its user turn (`history.slice(0, errorIndex-1)`), and re-submits — the user message appears exactly once. Bonus (flagged): the /api/ai history payload now filters out `isError` turns and maps to plain `{role, content}` so failed-request placeholders never reach the model and the wire shape is unchanged.
- **B — Copy on assistant turns**: new local `CopyTurnButton` (clipboard API, 1.2s Check→Copy icon swap, no toast; timer cleaned up on unmount). Placed after the assistant bubble, `self-end`, size-7 ghost icon, `aria-label`/`title` bilingual via new `L.copyAnswer` / `L.copied`.
- **C — Dedupe intro**: header sub keeps `t("aiDisclaimer")`; in-panel `t("aiIntro")` paragraph replaced with one short local line `L.askLine` ("Ask about your network, deals and follow-ups — or start with a prompt below."). Capability cards + suggestion chips kept.
- **D — Capability cards**: 01/02/03 mono numbers removed (the `flex justify-between` header row collapsed to just the icon tile). Each card is now a full-card `<button>` that does `setInput(t(cap.example))` — exactly matching suggestion-chip behavior; `title={t(cap.example)}` for hover discovery; focus-visible ring + `text-start` preserved. Mapping: Map-and-match→suggestIntro, Draft-and-follow-up→suggestFollowUps, Deals-and-commissions→suggestCommissions.
- **E — Status pill**: verified it already reflects thinking state (amber pulse + "Thinking…" when busy). EN label clarified "Standing by" → "Ready" (Arabic was already "جاهز" = ready; now both languages agree). Both labels bilingual local constants.

## network.tsx (UX-012)

- **F — Tags input**: beneath the tags Input in NewContactDialog there is now (1) a helper line `TAGS_HINT` ("Separate tags with commas" / "افصل الوسوم بفواصل", text-[11px] muted) and (2) a live chip preview row: `tagPreview` uses the EXACT same split as the submit path (`split(",").map(trim).filter(Boolean)`), rendered in the shared list-row chip style (`rounded-full border border-border/80 bg-background/60 px-1.5 py-0.5 text-[10px]`). Submit payload unchanged (still a comma string → string array).
- **G — Strength legend**: compact quiet line under the "Relationships" heading (only when relationships exist): `STRENGTH_LEGEND` = "Strength 1–5: 1 = new acquaintance · 5 = trusted" / "القوة 1–5: 1 = معرفة جديدة · 5 = علاقة موثوقة" (text-[11px], muted). Existing per-row `aria-label="strength X/5"` kept.
- **H — dir="auto"**: added to contact names in all row contexts: people list-row name, intro-request target/via name spans (per-name, not the whole line, so the localized "via" label doesn't hijack direction), relationship-row `other.name`, and path-row `via`/`via2` names.

## connections.tsx (UX-010)

- **I — Telemetry jargon**: four local `Record<Lang,string>` constants added. Tiles 1–2 unchanged (`t("statChannels")`, `t("statWatched")`). Tile 3 label → `STAT_CAPTURED_24H` ("Captured · 24h" / "الملتقط خلال 24 ساعة") instead of `t("statIngested24h")`. Tile 4 label → `STAT_AUTO_PROCESSING` ("Auto-processing" / "المعالجة الآلية") instead of `t("statPipeline")`; hint → `working ? STAT_AUTO_WORKING ("Processing captures…"/"جارٍ معالجة الالتقاطات…") : STAT_AUTO_IDLE ("Up to date"/"محدَّث")` instead of t("processing")/t("pipelineIdle"). `onClick → setView("inbox")` preserved. i18n.ts NOT edited (the old keys simply go unused in this file).
- **J — Disabled connect icons**: lucide `Link` imported. The two offline (disabled) "Connect" buttons that wrongly showed `Unlink` now show `Link`. The ENABLED connect-state buttons were also switched to `Link` (WhatsApp was MessageCircle, Telegram was Send) so the Connect affordance is icon-consistent across disabled↔enabled and across channels — interpretation of "keep icons consistent for enabled state". WhatsApp keeps its InlineSpinner while busy; `Unlink` remains on the two Disconnect buttons; MessageCircle/Send remain as channel identity icons elsewhere (card tiles, StatTiles, SourcesCard).

## settings.tsx (UX-011)

- **K — Section eyebrows**: chose the "drop eyebrows" approach (consistent everywhere): `SectionHead` reduced to `{title, sub?}` — the numbered `01–05` index spans and the mismatched eyebrows ("PROFILE" over "Session", etc.) are gone; all five section headings are self-evident. Dead `L.eyebrowProfile/Preferences/Integrations/Data/Audit` constants removed; `eyebrowWorkspace` kept for the ViewHeader.
- **L — Audit readability**: added `AUDIT_ACTION_LABELS` — a bilingual humanization map covering every action the API emits (33 entries: opportunity.create/update/delete/share/unshare, match.accepted/dismissed, evidence.create/verify/delete, inbox.capture/extract/status/delete, session.signin, task.create/update/delete, deal.create/update/delete, ledger.append, agreement.set, contact.*, company.create, introduction.*, connections.link/disconnect, ai.query, integrations.token.*). Badge now renders the humanized label with `?? e.action` raw-enum fallback, dropped `font-mono` (prose label), size 10px→10.5px. Entity ref (secondary muted mono), actor first name, and time column untouched. Judgment call (flagged): `auditActionTone()` regexes only matched `^VERB` but real actions are `entity.verb`, so NO row was ever tone-classified; fixed to also suffix-match the trailing verb (delete/remove/wipe/disconnect→destructive; create/add/post/append/link/provisioned→emerald; update/patch/set/rotate/switch/share/unshare/verify/extract/status/request/accepted/dismissed→amber; signin/query→neutral) — this restores the documented "governance voice" intent.
- **M — Setup CTAs**: the two "Setup required" direct cards (WhatsApp Business API (direct), Direct mailbox (IMAP)) carry a small ghost button `L.goToChannels` ("Go to Channels" / "الانتقال إلى القنوات") + RTL-mirrored ArrowRight → `setView("channels")`, mirroring the existing integrations-hint-row pattern (reuses the same `setView` binding already in IntegrationsSection).

## Design-rule audit
- No raw hex introduced; only semantic tokens (destructive, emerald-700/400, amber-500, muted) — grep-verified zero new hex in the four files.
- No blue/indigo primary; sky only where pre-existing (Telegram accents, untouched).
- New font sizes: 10.5, 11, 11.5, 12, 12.5 px — all from the allowed set (the only size change to existing text is the audit badge 10→10.5px to conform).
- RTL: logical properties throughout (`ms-`, `self-end`, `rounded-es-sm`, `rtl:-scale-x-100` on arrows); `dir="auto"` additions improve mixed EN/AR rows.
- Accessibility: `role="alert"` error turns, bilingual aria-labels on the copy button, keyboard-operable cards (native buttons + focus-visible rings), legend + existing per-row strength aria-labels.

## Verification
- `bunx tsc --noEmit` → exit 0 (run twice, including after the final history-payload tweak).
- `bun run lint` (full project) → exit 0, no output; per-file `bunx eslint` on all four files → exit 0.
- dev.log tail: only normal prisma queries + `GET /api/dashboard 200` etc.; no compile errors or warnings from these files.
- git status: only the four owned files changed by this agent.

## Deviations / judgment calls
1. **ai.tsx A**: history sent to /api/ai now filters `isError` turns and maps to `{role, content}` — wire payload identical to before for normal turns, error placeholders never pollute model context (API untouched).
2. **connections.tsx J**: applied `Link` to the enabled Connect buttons as well (not only the disabled ones) for state-consistency; channel-branded MessageCircle/Send remain as identity icons elsewhere.
3. **settings.tsx L**: fixed the dead `auditActionTone()` prefix regexes (suffix match added) so the intended red/emerald/amber governance coloring actually fires; badge de-mono'd + 10→10.5px to fit the humanized label.
4. **settings.tsx K**: chose "drop eyebrows entirely" over "match eyebrows to headings" (matching would be pure duplication; headings are self-evident).
5. **ai.tsx E**: took the "clarify to Ready" option ("Standing by"→"Ready", EN only — AR already said جاهز).
6. **ai.tsx C**: kept a single short invitation line rather than removing the paragraph entirely (the eyebrow alone felt abrupt above the cards).
