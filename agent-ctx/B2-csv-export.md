# B2 - CSV Export (Opportunities + Deals)

Task: B2 from docs/BUILD-QUEUE.md (continuous build loop, NEXORA at /home/z/my-project).
Status: DONE (verified, queue updated; NOT committed per run instruction).

## What was built

CSV export for the Opportunities list and the Deals list, end to end:

- `src/lib/csv.ts` (new, server) - RFC-4180 helpers: `csvField` (quote fields containing comma/quote/CR/LF, double embedded quotes), `toCsv` (CRLF records), `csvMajor` (integer cents to spreadsheet-friendly major units, no thousands separators), `csvFilename` (dated `nexora-<what>-YYYY-MM-DD.csv`), `csvResponse` (UTF-8 body prefixed with `\uFEFF` BOM, `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment`), `csvStatusLabel` (bilingual status labels, server-safe copy of the shared.tsx dictionary).
- `src/lib/list-queries.ts` (new, server) - `visibleOpportunities(userId, {q, status, category})` and `visibleDeals(userId)`: the pre-B2 list-route scoping (owner-or-SHARED via `canSee` + q/status/category filters; deals: owner-or-participant) extracted verbatim. Both LIST routes and both EXPORT routes call these helpers - the export can never drift from what the list shows (no forked query logic).
- `src/app/api/opportunities/export/route.ts` (new) - GET, `requireUser` auth, accepts the list route's `q/status/category` params plus `lang=ar|en`. Columns: Title (EN), Title (AR), Status, Value, Currency, Contact, Company (contact's company), Owner, Created (ISO), Updated (ISO), Visibility (localized Private/Shared), Source (bilingual label for known keys, verbatim otherwise).
- `src/app/api/deals/export/route.ts` (new) - GET, `requireUser`, `lang` param (list route has no filters, so neither does the export). Columns: Title (EN), Title (AR), Status, Value, Currency, Counterparty, Owner, Collected (PAYMENT ledger sum), Earned (EARNED ledger sum), Created (ISO), Closed (ISO, empty while open).
- `src/lib/download.ts` (new, client) - `downloadCsv(path, fallbackName, lang)`: fetches through `fetchWithSession` (same session transport contract as api(); 401 broadcasts `nexora:unauthorized`), takes the filename from Content-Disposition (regex, fallback to caller's dated name), blob -> `URL.createObjectURL` -> anchor click -> revoke.
- `src/components/nexora/views/opportunities.tsx` - "Export CSV" / "تصدير CSV" outline button in ViewHeader (Download icon size-4, `h-8 max-sm:h-11` = 44px touch target, applied to the sibling New button too so the row stays aligned), `exporting` state with InlineSpinner + disabled, error toast via the view's `t("errorTitle")` pattern. Sends current q/statusF/catF + lang.
- `src/components/nexora/views/deal-room.tsx` - same button via the file's `L`/`lt()` i18n pattern (`L.exportCsv`), sends lang only.
- `src/lib/i18n.ts` - moved `SOURCE_LABELS`/`sourceLabel` here from opportunities.tsx (canonical home; now shared by the view and the export route - no duplicated vocabulary).
- `src/app/api/opportunities/route.ts`, `src/app/api/deals/route.ts` - GET refactored onto the shared helpers (identical behavior; opportunities list contact payload now also carries the contact's company - additive, ignored by the existing client type).
- Docs: `docs/API.md` (two endpoint rows), `docs/BUILD-QUEUE.md` (B2 -> done + done-log row).

## Key decisions

- Shared query helpers instead of copy-pasting scoping into the export routes (task hard requirement).
- `lang` query param (default en) drives headers, biText name picks, status/visibility labels, source labels - the file mirrors the screen in either language.
- Title always exports BOTH EN and AR columns (spec); other name fields use biText.
- Opportunities export has Created + Updated (the model has no closed date - never fabricated); Deals export has Created + Closed (closedAt).
- Currency exports as the ISO code (data-honest for spreadsheets); money as plain major-unit numbers without separators.

## Verification (all pass)

- `bunx tsc --noEmit` 0; `bun run lint` 0; `bun run test` 253/253.
- curl: sign-in + export both endpoints; BOM bytes EF BB BF; escaping unit-checked in bun REPL (comma/quote/CRLF/newline/null); 401 without session; filter parity (list OPEN 8 = export 8; q=customs 1 = 1); Basem's export = his list (10) and excludes Ibrahem's PRIVATE rows (Rayd, Shifa) while including his own private (Tamkeen) - no leak.
- agent-browser (1440 + 390, EN + AR, light + dark): buttons present with correct aria-labels; click fires GET /export with the current filters; blob download verified via instrumented createObjectURL (text/csv blob, 2483 B); spinner + disabled caught in-flight; error toast verified by aborting the route; RTL icon transform none (no flip); 44px heights at 390px with no horizontal overflow on either view; zero console/page errors in all states; in-page fetch with credentials omitted returns 401 on both endpoints.
- Screenshots: /tmp/b2-opps-1440-en-light.png, /tmp/b2-opps-390-en.png, /tmp/b2-deals-dark-ar.png.

## Notes for later runs

- Do not fork the scoping: any new list/export surface should import from `src/lib/list-queries.ts`.
- `csvStatusLabel`/SOURCE vocab now exist server-side; if statuses change, update `src/lib/csv.ts` and shared.tsx together (noted in file comments).
- The queue protocol's commit step was skipped for this run (explicit instruction: DO NOT commit).
