# Task B — Server-error localization, settings/MC leaks, deal counterpartyAr

Task ID: B (parallel with A). All edits restricted to assigned files. Verified: `bunx tsc --noEmit` clean, `bun run lint` clean, dev.log healthy (all routes 200).

## Files touched

- `src/lib/i18n.ts`
- `src/components/nexora/views/inbox.tsx`
- `src/components/nexora/views/settings.tsx`
- `src/components/nexora/views/opportunities.tsx` (only the counterpartyAr lines ~311-313; Task A's SelectItem/pct regions untouched)
- `src/lib/store.ts` (DealDraft only)
- `src/app/api/deals/route.ts` (POST body only)
- `src/components/mission-control/panel.tsx`
- `src/components/mission-control/widget.tsx`

## Fix 1 — SERVER_ERRORS extension (i18n.ts, lines 799-877)

Added 18 entries as specified (en identical to key), grouped with section comments: rate limiting/transport, document/voice ingestion, deal ledger/commissions, channels/connections, ownership guards, matching/sync.

**Important discovery:** the listed key `"Only the owner can edit/delete this opportunity"` is NOT emitted by any route — the server actually emits `"Only the owner can edit this opportunity"` (opportunities/[id]/route.ts:43) and `"Only the owner can delete this opportunity"` (same file, :76). I added the listed combined key AND both real variants so the guard is live in AR, not dead code. Also noted but NOT added (outside task list): `"Only the owner can change sharing"` (opportunities/[id]/share/route.ts:18).

Arabic strings added (for review):
- طلبات كثيرة — تمهّل قليلًا.
- خطأ داخلي في الخادم
- لم يُرجع تحويل الصوت أي نص
- صيغة .doc القديمة غير مدعومة — احفظ الملف بصيغة .docx أو PDF
- للصفقة سجل مالي. أغلقها بدلًا من حذفها — قيود السجل المالي غير قابلة للتغيير.
- حدّد اتفاقية العمولة قبل تسجيل العمولات المكتسبة
- نسب العمولة تتجاوز ١٠٠٪
- يجب أن يكون المبلغ موجبًا
- هذه القناة متصلة بالفعل
- رقم هاتف صالح مطلوب
- أكواب الإقران خاصة بواتساب فقط
- افصل القناة قبل إزالتها
- مالك الفرصة فقط يمكنه تعديلها أو حذفها
- مالك الفرصة فقط يمكنه تعديلها / مالك الفرصة فقط يمكنه حذفها (bonus real-emitted variants)
- مالك جهة الاتصال فقط يمكنه تعديلها
- كاتب الملاحظة فقط يمكنه إزالتها
- لم يتم العثور على الفرص المتطابقة
- فشلت المزامنة
- الرمز مطلوب لتيليجرام (الصق رمز BotFather)

## Fix 2 — serverMessage prefix rules (i18n.ts, lines 880-918)

Added `SERVER_ERROR_PREFIXES: Array<{prefix, renderAr}>` module table + AR-only prefix pass in `serverMessage`, placed after the exact-match lookup and before the "Request failed (N)" regex (existing behavior preserved):

- `"No readable text found in "` → strips trailing `" (scanned image PDFs are not OCR-ready yet)"`, renders: `لم يُعثر على نص قابل للقراءة في ${name} (ملفات PDF الممسوحة ضوئيًا لا تدعم التعرّف الضوئي بعد)`
- `"Could not read "` → name = text before `" — "`, detail dropped in AR: `تعذّرت قراءة ${name}`

EN keeps the original message verbatim in both cases. Runtime-verified with real inputs (bun script, since deleted): Arabic file names, EN pass-through, unknown passthrough all correct.

## Fix 3 — inbox.tsx document-upload errors (lines 5, 284-295)

- Import: added `serverMessage` to the existing i18n import.
- `onDocFile`: both raw throws wrapped — `throw new Error(d.error || "Authentication required")` → `throw new Error(serverMessage(String(d.error || "Authentication required"), lang))`; same for the `Request failed (${res.status})` fallback. `lang` confirmed in scope (InboxView destructure, line 117). Comment updated to note the ai.tsx parity. ErrorState call site (~line 390) untouched as instructed.

## Fix 4 — settings.tsx

- a) AUDIT_ACTION_LABELS line 100: added `"connections.remove": { en: "Removed channel", ar: "أزال قناة" }` after connections.disconnect (verified the server emits this action: connections/[id]/route.ts:72).
- b) Line 445: `description: String(d.revoked)` → `description: localDigits(lang, d.revoked)` (localDigits accepts number|string; lang in scope at SecuritySection line 390). Added `localDigits` to the i18n import.

## Fix 5 — Deal counterpartyAr wiring

- a) `src/app/api/deals/route.ts` POST (line 61-63): added `counterpartyAr: body.counterpartyAr?.trim() || null` to the db.deal.create data — same trim/normalize contract as counterparty/titleAr. Prisma Deal model already has the column (schema.prisma:298); GET returns it (no select clause on scalars).
- b) `src/lib/store.ts` DealDraft (lines 58-60): added optional `counterpartyAr?: string` with mirror-column doc comment.
- c) `opportunities.tsx` createDealFromMatch (lines 312-313): added `counterpartyAr: other.contact?.nameAr ?? other.owner?.nameAr ?? ""` right after counterparty. Both `contact.nameAr` and `owner.nameAr` exist on the Opportunity type (api-client.ts:138/141).

**⚠️ FOR TASK A / ORCHESTRATOR — remaining wiring in deal-room.tsx (NOT mine to edit):** the NewDealDialog does not yet carry counterpartyAr through. Needed there:
- line 758 form state: add `counterpartyAr: ""`
- line 768 prefill: add `counterpartyAr: prefill.counterpartyAr ?? ""`
- line 788 POST json body: add `counterpartyAr: form.counterpartyAr || null`
- lines 774/799 reset states: add `counterpartyAr: ""`
Deal list/sheet display already renders `biText(lang, d.counterparty, d.counterpartyAr)` (deal-room.tsx:378/388/485), so once Task A adds the form wiring, the value flows end-to-end.

## Fix 6 — mission-control/panel.tsx

- b) Module pct helper added after `lt` (lines 137-141): `function pct(lang, n) { return `${localDigits(lang, n)}${lang === "ar" ? "٪" : "%"}`; }` — used at all five spots: header verified/delivery percents (was lines 352/355), Metric delivery/verification values (was 640/641), evidence-confidence percent (was 657).
- a) Metric label (now line 685): `className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground"` → `className={mcEyebrowClass(lang)}` (already imported); added `const { lang } = useNexora();` to Metric. Note: mcEyebrowClass uses font-semibold vs previous font-medium — intentional per instruction to reuse the shared helper.
- c) Legend (now lines 670-677): added `const { lang } = useNexora();` and `cn("inline-flex items-center gap-1.5", lang === "ar" && "font-arabic")` — matches the ProbeChip/marketing conditional pattern; legend labels have no EN uppercase so no tracking branch needed.

## Fix 7 — mission-control/widget.tsx

Module-local pct helper (lines 11-15, same contract as panel's), used in the AR title string (line 47) AND the AR aria-label (line 75 — same Latin-% leak, fixed for consistency). EN branches keep `verified ${verification}%`. Added `type Lang` to the i18n import.

## Verification

- `bunx tsc --noEmit` → no output (clean).
- `bun run lint` → clean.
- `rg '}%'` in MC files → only EN-branch `%` remains (correct).
- dev.log tail → all 200s, no compile errors.
- serverMessage runtime sanity check executed (script removed after).

## Notes / skipped

- `"Only the owner can change sharing"` not added (not in task list) — flag for a future pass.
- inbox.tsx onVoiceFile already routes through `api()` which localizes centrally — no change needed there.
