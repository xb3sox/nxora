# Task A — Bilingual leak fixes (shared components, views, marketing)

Task ID: A (parallel with Task B, which owns app-shell.tsx / inbox.tsx / i18n.ts / settings.tsx / mission-control/*).
No prior work records existed in /agent-ctx when this task started (root-level /agent-ctx was not writable; records live in /home/z/my-project/agent-ctx/).
Date: 2025-11-21

## Scope discipline

Only the 7 assigned files were edited. `git status` shows one additional modified file
(`src/components/nexora/app-shell.tsx`) — that is Task B's work, not mine.

## Per-fix report

### Fix 1 — shared.tsx ErrorState English-only defaults (done)

File: `src/components/nexora/shared.tsx` (ErrorState, now lines 737-766).

- Import line 9: `import { localDigits } from "@/lib/i18n";` → `import { localDigits, makeT } from "@/lib/i18n";`
- Signature: dropped `title = "Something went wrong"` default; `title` stays optional.
- Body: added `const { lang } = useNexora();` and `const t = makeT(lang);` (useNexora was already imported).
- Render: `{title}` → `{title ?? t("errorTitle")}`; `{retryLabel ?? "Retry"}` → `{retryLabel ?? t("retry")}`.
- Dict keys `errorTitle` / `retry` already existed (i18n.ts lines 36-37); no new keys added.
- Effect: Arabic-mode failure screens on command-center, inbox, network, opportunities (all call
  `<ErrorState>` without `title`) now localize. Explicit `title`/`retryLabel` props keep winning.

### Fix 2 — network.tsx company SelectItem bypasses biText (done)

File: `src/components/nexora/views/network.tsx` line 854 (ContactFormDialog; `lang` from `useNexora()` at line 763; `biText` already imported at line 6).

Before: `{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}`
After: `{companies.map((c) => <SelectItem key={c.id} value={c.id}>{biText(lang, c.name, c.nameAr) ?? c.name}</SelectItem>)}`

`CompanyRow.nameAr?: string | null` exists in api-client.ts, so the mirror column is honored.

### Fix 3 — opportunities.tsx contact SelectItem bypasses biText (done)

File: `src/components/nexora/views/opportunities.tsx` line 1147 (opportunity form dialog; `lang` in scope — same component already branches on `lang === "ar"` at line 1105; `biText` already imported at line 6; `contacts` is `Person[]`, `Person.nameAr` exists).

Before: `{contacts.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}`
After: `{contacts.map((c) => <SelectItem key={c.id} value={c.id}>{biText(lang, c.name, c.nameAr) ?? c.name}</SelectItem>)}`

### Fix 4 — deal-from-match draft Arabic counterparty (SKIPPED — API does not accept it)

Verified per instructions:

- `src/lib/api-client.ts` `DealRow` DOES have `counterpartyAr?: string | null` (line 259) and the
  Prisma `Deal` model has the `counterpartyAr` column (schema.prisma line 298) — the READ side is bilingual.
- BUT `POST /api/deals` (`src/app/api/deals/route.ts` lines 55-66) only persists
  `title`, `titleAr`, `opportunityId`, `counterparty`, `valueCents`, `currency` — it never reads
  `body.counterpartyAr`, so sending it would be silently dropped.
- Additionally the `DealDraft` interface lives in `src/lib/store.ts` (lines 52-60), which is outside
  my assigned file list, so the draft type cannot be extended without touching an unassigned file.

Per the task instruction ("If the API does NOT accept counterpartyAr, skip and note it in your report"),
this fix was skipped. Follow-up needed by the API owner: accept `counterpartyAr` in the POST body
(`counterpartyAr: body.counterpartyAr?.trim() || null`), then extend `DealDraft` in store.ts and thread
`other.contact?.nameAr ?? other.owner?.nameAr ?? ""` through `createDealFromMatch` (opportunities.tsx ~line 311).

### Fix 5 — deal-room.tsx SplitDialog raw participant name (done)

File: `src/components/nexora/views/deal-room.tsx` lines 983-984 (SplitDialog; `lang` from `useNexora()` at line 929; participant `user.nameAr` exists on DealRow.participants type).

Before:
```tsx
{p && <UserAvatar name={p.user.name} hue={p.user.hue} size={26} />}
<span className="min-w-0 flex-1 truncate text-[13px]">{p?.user.name}</span>
```
After (settlement-statement pattern from lines 588-589, incl. `dir="auto"`):
```tsx
{p && <UserAvatar name={biText(lang, p.user.name, p.user.nameAr) ?? p.user.name} hue={p.user.hue} size={26} />}
<span dir="auto" className="min-w-0 flex-1 truncate text-[13px]">{biText(lang, p?.user.name, p?.user.nameAr) ?? ""}</span>
```

### Fix 6 — action-center.tsx Latin `%` and `/` (done)

File: `src/components/nexora/views/action-center.tsx`.

- Added local helper after `lt()` (now lines 51-54), same contract as deal-room.tsx/opportunities.tsx/inbox.tsx:
```ts
/** Localized percent — Arabic-Indic digits with the Arabic percent sign (deal-room pattern). */
function pct(lang: "en" | "ar", n: number): string {
  return `${localDigits(lang, n)}${lang === "ar" ? "٪" : "%"}`;
}
```
- ProgressRing aria-label (now line 312): localized "of" word copied from the same component's own
  pattern (line 318: `{lang === "ar" ? "من" : "of"}`):
  Before: `label={localDigits(lang, `${doneAll} / ${all.length} — ${ratio}%`)}`
  After: `` label={`${localDigits(lang, doneAll)} ${lang === "ar" ? "من" : "of"} ${localDigits(lang, all.length)} — ${pct(lang, ratio)}`} ``
- Visible CountUp text (now line 314):
  Before: `format={(n) => localDigits(lang, `${Math.round(n)}%`)}`
  After: `format={(n) => pct(lang, Math.round(n))}`

In AR the ring now renders `٤٣٪` (Arabic percent U+066A + Arabic-Indic digits) and the label reads
"٣ من ٧ — ٤٣٪" instead of "3 / 7 — 43%".

### Fix 7 — deal-room.tsx Latin `%` in agreement chips (done)

File: `src/components/nexora/views/deal-room.tsx` (pct helper existed at line 46).

- Deal-card agreement chip join (now line 463):
  Before: `` · {localDigits(lang, d.agreements.slice(0, 3).map((a) => `${a.percent}%`).join(" / "))} ``
  After: `` · {d.agreements.slice(0, 3).map((a) => pct(lang, a.percent)).join(" / ")} ``
  (kept `" / "` join separator — same convention as i18n.ts `placeListLabel`, which joins AR lists with " / " too)
- Agreement chip percent (now line 628):
  Before: `<span className="tnum font-semibold">{localDigits(lang, a.percent)}%</span>`
  After: `<span className="tnum font-semibold">{pct(lang, a.percent)}</span>`

### Fix 8 — hero.tsx / mockups.tsx hardcoded `copy.visVoiceTime.en` (done)

- `src/components/marketing/hero.tsx` VoiceBubble: `const { isAr } = useLang();` → `const { lang, isAr } = useLang();`
  (line 57), and line 70: `{copy.visVoiceTime.en}` → `{copy.visVoiceTime[lang]}`.
- `src/components/marketing/mockups.tsx` VoiceNoteBubble: `const { isAr } = useLang();` → `const { lang, isAr } = useLang();`
  (line 127), and line 146: `{copy.visVoiceTime.en}` → `{copy.visVoiceTime[lang]}`.
- `useLang()` (marketing/lang.tsx) exposes `lang`; surrounding copy fields in both files already use the
  `copy.xyz[lang]` indexing pattern. Note: `copy.visVoiceTime` is currently `{ en: "0:42", ar: "0:42" }`
  so the visible output is unchanged today — the fix makes the components honor the AR side if copy.ts
  ever diverges (e.g. "٠:٤٢"). copy.ts was not touched (outside assigned list).

## Verification

- `bunx tsc --noEmit` → clean (no output, exit 0).
- `bun run lint` (eslint .) → clean (no findings).
- Grep over `src/components` for the audited leak patterns (`visVoiceTime.en`, `title = "Something went wrong"`,
  `?? "Retry"`, `` `${Math.round(n)}%` ``, `` `${a.percent}%` ``, raw `<SelectItem …>{c.name}`) → no matches remain.
