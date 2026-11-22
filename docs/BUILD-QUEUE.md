# NEXORA — Continuous Build & Polish Queue

Living queue for the hourly build loop. Each run: pick the top `pending` item → build it → verify → commit → update this file. When everything is `done`, the loop retires itself.

## Run protocol (every run, in order)

1. Read this file. Pick the first `pending` item (skip `blocked`).
2. Mark it `in_progress` in this file, commit nothing yet.
3. Build it. Delegate to subagents: **opus** (glm-5.3 max) for complex design/architecture, **haiku** (glm-5.3-flash) for straightforward implementation. Frontend design work → `frontend-styling-expert`.
4. Verify: `bunx tsc --noEmit` → 0 · `bun run lint` → 0 · `bun run test` → all pass · UI changes → agent-browser check (EN + AR, light + dark, 1440 + 390, zero console errors).
5. Commit (`git add -A && git commit -m "..."`). Update this item to `done` with one-line evidence. Commit the queue update too.
6. Report ultra-brief (emoji table). If an item turns out invalid, mark `wontdo` with reason.

### Hard rules (never break)
- NEVER `bun run build`. NEVER restart the dev server (watchdog owns it; port 3000).
- NEVER write test code. Existing suites must stay green.
- One item per run max — depth beats breadth.
- z-ai upstream may 429: if an item needs z-ai (AI/LLM/VLM), probe first (`timeout 45 bun -e "import ZAI from 'z-ai-web-dev-sdk'; const z=await ZAI.create(); try{await z.chat.completions.create({messages:[{role:'user',content:'hi'}],max_tokens:3});console.log('UP')}catch{console.log('DOWN')}"`); if DOWN, skip AI items this run, pick the next non-AI item.
- Access code `nexora`; session cookie + `x-csrf-token` from GET /api/session.
- No emojis in code. No indigo/blue. Emerald accent only.

## Queue

### Business / logic
- [x] `done` **B1 · Deal board drag-and-drop** — HTML5 native DnD (zero deps) to move deals between pipeline stages on the Deals board; click-advance stays as fallback; optimistic UI + PATCH /api/deals/:id on drop; keyboard-accessible alternative (stage menu in card). Done when: drag a deal across stages in browser EN+AR, persists after reload, tsc/lint/tests green.
- [x] `done` **B2 · CSV export** — Opportunities + Deals lists export to CSV (server route, UTF-8 BOM for Excel Arabic, filename dated; button in view header, 44px target). Done when: browser download contains current filtered rows, Arabic renders in Excel.
- [ ] `pending` **B3 · Contact merge/dedupe** — People view: merge two contacts (reassigns opportunities, tasks, captures; keeps both names as aliases; audit-logged). Done when: E2E manual merge in browser, counts add up, no orphans.
- [ ] `pending` **B4 · Conversion funnel viz** — Command Center: captures→opportunities→deals→settled funnel as a lightweight SVG bar strip (no recharts), bilingual labels, honest gaps. Done when: renders with real counts EN+AR light+dark.

### UX
- [ ] `pending` **U1 · Keyboard shortcuts** — j/k list nav, `/` focus search, `g` then 1-9 view switch, `?` shortcut sheet; all documented in a bilingual dialog; focus-visible rings everywhere. Done when: browser-verified EN+AR, zero console errors, no shortcut conflicts with inputs.
- [ ] `pending` **U2 · First-run onboarding checklist** — Command Center card for fresh sessions: 3 steps (connect a channel / confirm first capture / create first opportunity) with live completion state, dismissable. Done when: shows for a clean account, steps auto-check, hides once done.
- [ ] `pending` **U3 · Toast + focus-ring consistency sweep** — every destructive/irreversible action has an undo-hint or confirm; one toast recipe app-wide; visible focus rings on all interactive elements (44px targets already done D21). Done when: sweep all 9 views, list fixes, verify.

### Design
- [ ] `pending` **D1 · Inbox premium pass** — scored 6.0 (lowest app view with People): row rhythm, settled-state texture, filter tabs refinement, draft-panel depth (elevation scale exists — apply it fully). Done when: VLM probe ≥7 or reasoned self-review with before/after, EN+AR verified.
- [ ] `pending` **D2 · People view premium pass** — scored 5.5: card grid rhythm, last-activity texture, relationship chips hierarchy. Same acceptance as D1.
- [ ] `blocked` **D3 · VLM re-audit of premium redesign** — re-score all 9 screens vs the 5.0-6.5 baseline (screenshots already captured at /tmp/re-*.png if still present; otherwise re-capture). Blocked by z-ai 429 quota — probe first; unblocks automatically when quota resets.

### Ops
- [ ] `pending` **O1 · SEO finishing** — sitemap.xml + robots.txt for the marketing routes, per-page metadata polish, canonical URLs. Done when: fetch sitemap 200 with all sections, no console errors.
- [ ] `pending` **O2 · Lazy-load heavy views** — next/dynamic for the heaviest app views (deal-room, ai) with skeletons; measure TTI before/after via agent-browser timing. Done when: initial /app payload smaller, views still instant on nav.

## Done log (append, newest first)

| Date | Item | Evidence |
|---|---|---|
| 2026-11-22 | B2 · CSV export | lib/csv.ts + lib/list-queries.ts (list routes refactored onto the SAME scoping helper — no fork) + /export routes + lib/download.ts + 2 header buttons; browser-verified: BOM bytes EF BB BF, RFC-4180 escaping, filters ride the URL (status/q), rows match visible list EN+AR (11/8/1 opps, 2 deals), 401 unauth, partner-B export excludes partner-A private; tsc 0 · lint 0 · tests 253/253 · zero console errors. |
| 2026-11-22 | B1 · Deal board drag-and-drop | deal-room.tsx only: owner-gated draggable cards + lane drop targets routing through existing moveStage; synthetic DragEvent drag ACTIVE→WON verified EN+AR light+dark, persists after reload, same-lane drop no-op, cancel via dragend; tsc 0 · lint 0 · tests 253/253 · zero console errors. |
