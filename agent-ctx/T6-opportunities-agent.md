# T6 — Opportunities view (src/components/nexora/views/opportunities.tsx)

Task: WRITE CODE, modify ONLY `src/components/nexora/views/opportunities.tsx`. No other file touched.
Verification: `bunx tsc --noEmit` → 0 errors (whole project); `bun run lint` → 0 errors for this file
(only a pre-existing warning in inbox.tsx, owned by another agent); dev.log clean, no compile failures.

## Changes delivered (A–K)

- **A. Detail-sheet infinite spinner fixed.** Added `detailError` state. `openDetail` is now a
  `useCallback` that sets `detailError` on fetch failure and renders `ErrorState` (from shared) inside
  the sheet with a Retry button (`onRetry` re-calls `openDetail(selected)`). Also added a monotonic
  `detailReq` ref so a stale response for a previously-opened opportunity can never paint the wrong
  sheet (race guard). The spinner now only shows when `!detail && !detailError`.
- **B. Owner status transitions.** New `setStatus(o, status)`: optimistic update on list + sheet copy,
  `PATCH /api/opportunities/[id] { status }`, merge the returned `{ opportunity }` (refreshes
  `updatedAt` for sort correctness), success toast `STATUS_UPDATED`; on failure it reverts both copies
  and toasts destructive. UI: a bordered "Pipeline status" row in the detail sheet (owner-only) with a
  Select of OPEN / MATCHED / NEGOTIATION / WON / LOST (`OWNER_STATUSES`). If the current status is not
  in that list (e.g. ARCHIVED), it is prepended as an extra option so the Select never shows blank.
  Non-owners see only the badge. Ownership: `selected.ownerId === user.id || selected.owner?.id === user.id`.
- **C. Create-or-edit dialog.** `NewOpportunityDialog` renamed to `OpportunityFormDialog` with new
  props `editing: Opportunity | null`, `prefill: OpportunityDraft | null`, `onUpdated(o)`. New
  "Edit" outline button in the detail-sheet header chips row (owner-only, Pencil icon). On open, the
  form prefills from the record — budget as major-unit string (`String(budgetCents / 100)`), category/
  priority/currency validated against the option lists. Save PATCHes the form and calls `onUpdated`,
  which merges the server record into the list row and the sheet's `selected`. Dialog title/description/
  submit label switch to edit mode (`EDIT_TITLE` / `EDIT_SUB` / `t("save")` vs `t("newOpportunity")` /
  `t("captureNote")` / `t("create")`). Currency select now also keeps a non-standard currency selectable.
- **D. Sort control.** Shared `Segmented` radiogroup in the toolbar after the status/category selects:
  Recent (updatedAt desc — previous default), Budget (budgetCents desc, nulls last via `?? -1`), Priority
  (URGENT>HIGH>MEDIUM>LOW via `PRIORITY_RANK`, tie-break updatedAt desc). Client-side over the filtered
  list (`sorted`), grid maps `sorted`. `ariaLabel={SORT_ARIA[lang]}`.
- **E. Legend chips are real filters.** Each Pipeline-pulse status chip is now a `<button type="button">`
  wired to the same `statusF` state as the status Select, keeps its count + status dot, gets
  `aria-pressed` + `aria-label`, and an active style (primary tint + ring). Clicking an active chip
  toggles back to ALL (deliberate small extension so a pressed chip can be unpressed).
- **F. oppDraft consumed.** `useEffect` on `store.oppDraft`: sets `editing=null`, stores the draft in a
  `prefill` state, opens the dialog, then `clearOppDraft()`. The dialog prefills from it on open
  (validated category/currency). Works both when already on the view and when arriving from Inbox,
  because the effect fires on mount and on change. `prefill` is cleared when the dialog closes.
- **G. focus (kind "opportunity") consumed.** Same pattern as deal-room: waits while `loading`, then
  `clearFocus()` and `openDetail(found)` if the id exists in the loaded list; unknown ids are consumed
  silently. `openDetail` is declared before the effect (deps array references it — TDZ-safe).
- **H. Shared ViewHeader.** Removed the local hand-rolled serif header; the page now uses
  `ViewHeader` from shared with eyebrow (local "Deal flow" const), `t("opportunities")`,
  `t("opportunitiesSub")` and the New opportunity button as `action`.
- **I. Full form reset.** Extracted `BLANK_FORM` baseline. After a successful create the form resets to
  it (previously category/priority/location/timeline/contactId/currency/visibility leaked). Every dialog
  open also starts from a known state (edit prefill / draft prefill / blank) — closing an edit and
  reopening "New opportunity" no longer shows stale values.
- **J. Single error feedback.** Missing-title submit now only sets the inline red hint
  (`setTitleError(true)`); the duplicate destructive toast was removed.
- **K. Cleanup.** Local `hueFromString` removed — imported from shared (still used for the contact
  monogram in the card avatar cluster). Local `ViewHeader` removed (see H). New module-level helper
  `byUpdatedDesc`. Unused `user` destructure removed from the dialog. `STATUS_DOT` / `CATEGORY_TONES` /
  `CATEGORY_BAR` stay: they mirror unexported shared internals / are view-specific design tokens — not
  trivially replaceable. New icons: Pencil, History, Banknote, Flag.

## New local bilingual constants (i18n.ts NOT touched, per instructions)

`EDIT, EDIT_TITLE, EDIT_SUB, CHANGES_SAVED, STATUS_UPDATED, PIPELINE_STATUS, PIPELINE_FLOW,
MATCH_REFRESH_HINT, SORT_ARIA, SORT_RECENT, SORT_BUDGET, SORT_PRIORITY, FILTER_STATUS_ARIA`

## Integration notes for parallel agents

- After create, the toast description carries the hint "match suggestions refresh automatically"
  (server recomputes matches on POST/PATCH — no client work needed).
- `OpportunityFormDialog` external contract (in case another view ever reuses it):
  `{ open, onOpenChange, editing, prefill, onCreated, onUpdated }`.
- The status Select in the sheet and the legend chips share the `statusF` filter state; the card grid
  uses the `sorted` array (filtered + sorted) while the Pipeline pulse counts still use `visible`.
- API contracts used (verified against route code): `GET /api/opportunities/[id] → { opportunity,
  evidence, tasks }`, `PATCH /api/opportunities/[id] → { opportunity }` (owner-only, budget
  string/number/null → cents), `POST /api/opportunities/[id]/share`.

## Deviations / judgement calls

1. Legend chip click on an already-active chip returns the filter to ALL (toggle-off) — keeps
   `aria-pressed` semantics honest.
2. Status Select includes the current status as an extra option when it is outside the 5 transition
   states (e.g. ARCHIVED) so the trigger never renders empty.
3. Race-guard ref added in `openDetail` (stale fetch can no longer overwrite a newer sheet).
4. `onUpdated` merges the raw PATCH response (scalars only) over existing rows, preserving
   owner/contact relations.
