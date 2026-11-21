# Task 3 — Native Arabic editorial review of public marketing strings

Task ID: 3 (parallel with Tasks 1 and 2, which own session/i18n/api/docs — untouched here)
Agent: Arabic marketing copy review (ROADMAP register #20)
Date: 2025-11-21

## Scope discipline

Files edited (exactly two, both in my assigned list):
- `src/components/marketing/copy.ts` — 13 Arabic string values changed (one line each; keys, `Bi` type, structure, EN values untouched)
- `src/components/marketing/hero.tsx` — one span gained `isAr && "font-arabic"` (companion to a copy change; see change 4)

Extraction grep over the whole marketing folder found Arabic literals only in copy.ts (the single
source of truth) plus: footer.tsx `"English · العربية"` signature (intentionally hardcoded,
language-neutral — reviewed, no change), "س" avatar letters in hero.tsx/showcase.tsx (fine),
comments. mockups.tsx and faq-data.ts contain no Arabic literals of their own (all strings flow
from copy.ts). Total pairs reviewed: **205** (193 `copy` keys + 12 FAQ question/answer strings).

## Method

1. **Pass 1** — scratch script `/home/z/ar-review/review-pass1.ts` (bun + z-ai-web-dev-sdk),
   5 batches of 42/37 pairs, native-Saudi-copy-editor system prompt, terminology contract
   (الفرص/الصفقات/الالتقاط/المتابعات/الشبكة, matching src/lib/i18n.ts). Result: 202 KEEP, 3 FIX.
2. **Independent full read** — I (final editor) re-read all 205 pairs myself and raised 16
   additional candidates the LLM had passed over (consistency, diacritics, digit-script, register).
3. **Pass 2** — `/home/z/ar-review/review-pass2.ts`, fresh LLM context, 17 candidates
   (3 pass-1 FIX + 14 of mine): 10 ACCEPT, 5 REJECT, 2 AMEND.
4. **Tiebreakers** — two micro-reviews (pricingTitle form; tierOrg3 accuracy).
5. Applied 13 changes where evidence agreed or the fix was clearly correct; rejected the rest.

## Applied changes (13)

| # | Key | Old AR → New AR | Reason |
|---|-----|-----------------|--------|
| 1 | navFaq | الأسئلة → الأسئلة الشائعة | Standard full FAQ term; pass1 FIX + pass2 ACCEPT; nav has room (verified in browser) |
| 2 | heroSub | …الملاحظات الصوتية… → …الرسائل الصوتية… | "الملاحظات الصوتية" is a literal calque of "voice notes"; الرسائل الصوتية is the Saudi/WhatsApp term and matches the other 10 occurrences in the file |
| 3 | visVoiceTime | 0:42 → ٠:٤٢ (ar) | In-app Arabic converts all numbers via localDigits (Arabic-Indic); mockup should match the real product; Task A's record anticipated exactly this divergence |
| 4 | visMatchBadge | 92% → ٩٢٪ (ar) | In-app pct() renders Arabic-Indic digits + Arabic percent sign (U+066A); hero.tsx badge span gained `font-arabic` so it renders in IBM Plex Arabic (computed font verified in browser; the showcase.tsx twin span resolves to the same font via the default stack, so no edit needed there — and showcase.tsx is outside my file list) |
| 5 | ledgerAgreed | متُفق عليه → متفق عليه | Stray damma on taa without shadda ("متُفق") is an incorrect diacritic; plain form parallels مكتسب/مدفوع |
| 6 | tileAskCopy | «من يعرفني بشركة كذا؟» → «من يعرّفني بشركة كذا؟» | Missing shadda garden-paths to "he knows me"; يعرّفني = introduce me, matching the site's تعريف vocabulary (tileAskQ, statHopsNote, tierPartner4, i18n's تعريفي بشركة تمكين) |
| 7 | operatorsTitle | صُمم من تقني… → صُمم على يد تقني… | Passive + من as agent is unidiomatic; على يد is the natural agent phrase |
| 8 | howDesc | …العمل المكرر. → …العمل المكرر بهدوء. | Restores the deliberate brand word "quietly" (also بهدوء in heroSub) which the Arabic had dropped |
| 9 | faq6q | لمن هو نيكسورا؟ → لمن صُمم نيكسورا؟ | "لمن هو" is stiff/literal; matches operatorsEyebrow "لمن صُمم" |
| 10 | faq4q | هل العربية مدعومة بشكل حقيقي؟ → هل العربية مدعومة فعلًا؟ | "بشكل حقيقي" is the classic calque of "really"; فعلًا is cleaner |
| 11 | footerRequestAccess | اطلب وصولًا → اطللب الوصول → **اطلب الوصول** | Definite set-phrase reads better as a link/button label (used in footer AND org-tier CTA) |
| 12 | pricingTitle | خاص، وبالتعريف. → خاص، وبالدعوة. | التعريف garden-paths to "by definition"; بالدعوة is faithful to "by invitation" and consistent with pricingDesc "الشركاء المدعوين". (Dissent documented: pass-2 AMEND preferred بالتعريفات as a product tie-in; tiebreak preferred بالتزكية. Final editor chose clarity + EN fidelity — headline must be instantly clear without helper context.) |
| 13 | tierOrg3 | تجهيز ودعم مميز → تجهيز وأولوية في الدعم | "دعم مميز" (distinguished support) mistranslates "priority support" (faster queue); micro-review agreed |

## Rejected proposals (avoided over-editing)

- tileUnderstandTitle "يفهم المحتوى بذكاء" (pass-1 FIX) — adds بذكاء not in EN "It understands"; breaks
  the terse parallel with its sibling tile titles. Rejected by pass 2 and by final editor.
- opBuilderTitle "لمَّار" (pass-1 FIX) — not a real/understandable word; التقني is the established
  persona term (operatorsTitle) and consistent. Rejected.
- tileDealsCopy split ("من اتفق، وعلى ماذا…") — current "من اتفق على ماذا" is conversational and
  fits the plain-human tone. Pass 2 REJECT; kept.
- visSample نموذج → مثال — pass 2 REJECT; نموذج is fine for a "Sample" demo-data tag. Kept.
- opDealmaker1 بالعمل → في العمل — Gulf Arabic prefers بالعمل for premium Saudi copy. Pass 2 REJECT; kept.

## Consistency sweep (final)

- Terminology verified uniform across all 205 strings: الفرص / الصفقات / الالتقاط / الشبكة / تعريف(-ات) /
  الرسائل الصوتية (now 100% after change 2).
- Arabic punctuation (، «» ؟) correct everywhere; no Latin , ; ? inside Arabic strings (regex-verified).
- Digits per convention: prices keep Latin digits (800,000 / 48,000 / 16,000 ريال — unchanged, per task
  spec and existing marketing convention); mockup numerals that mirror in-app UI are now Arabic-Indic
  (٠:٤٢, ٩٢٪) matching the in-app localDigits/pct conventions. Day-flow times (07:30…) are plain
  `time: string` fields (not Bi) — left untouched by design (type structure frozen).
- EN strings: no changes (no glaring typos found).

## Verification

- `bunx tsc --noEmit` → clean (exit 0).
- `bun run lint` → clean (exit 0, no findings).
- Browser (agent-browser): EN page renders; AR toggle verified — all 13 changes confirmed present in
  the AR DOM (nav label, hero sub, ٠:٤٢, ٩٢٪ ×2, متفق عليه, يعرّفني, بهدوء ×2, على يد, بالدعوة,
  أولوية في الدعم, اطلب الوصول, مدعومة فعلًا, لمن صُمم نيكسورا).
- Full-page AR screenshot + z-ai vision critique: verdict — no broken/garbled text, no RTL problems,
  "the rest reads smooth and natural in an acceptable Saudi marketing tone". The critique's three
  "unnatural" quotes were verified as OCR hallucinations (grep + DOM: strings don't exist / misread
  صفقتك→صيغتك, واتساب→ياسس). A 2.5x-zoom element re-check confirmed ٩٢٪ renders as proper
  Arabic-Indic digits + ٪ in IBM Plex Arabic, cursive joins intact.
- dev.log tail: all 200s, no errors after edits.
- `git status`: only copy.ts + hero.tsx from this task (other modified files belong to Tasks 1/2).

Scratch scripts and screenshots live in /home/z/ar-review/ (outside the repo): review-pass1.ts,
review-pass2.ts, tiebreak-pricing.ts, tiebreak-tierorg3.ts, pass1-results.json, pass2-results.json,
ar-full.png, ar-opp-card.png, ar-badge-zoom.png, vision-critique.json, vision-zoom2.json.
