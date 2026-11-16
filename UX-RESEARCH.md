# NEXORA — UX Research for the Public Marketing Website Redesign

**Task:** 2-b · UX research input for the world-class SaaS marketing site redesign
**Method:** Read-only codebase exploration (no user interviews, no analytics, no customer feedback exist — none is claimed). Founder statements are treated as authoritative and quoted verbatim. Everything else is either a verifiable repo FACT or a labeled ASSUMPTION.
**Audience:** Design + implementation team building the new public site at `/` (app moves to `/app`).
**Scope:** One file — `UX-RESEARCH.md`. No other file modified.

---

## 1. Executive summary

- **There is no marketing site today.** `src/app/page.tsx` renders the entire NEXORA product client-only (`ssr: false`) at the root URL. The redesign creates NEXORA's first public, crawlable face and relocates the app to `/app`. This is a structural fact, confirmed by `src/app/page.tsx`, `src/app/layout.tsx`, and the absence of any other `page.tsx` or landing route.
- **The product is real and unusually deep.** Ten modules (Command Center, Inbox, Opportunities, Network, Connections, Deal Room, Action Center, Evidence, Nexora AI, Settings) are implemented with server-side permission logic, an append-only ledger, and a deterministic, explainable matching engine (`prisma/schema.prisma`, `src/app/api/matches/route.ts`). The site can market **built** capability, not vaporware.
- **Two principals only, by founder statement:** "Basem Sufan (Strong technical expertise and smart)" and "Ibrahem Darmosh (has a lot of strong connections and most of his connections using whatsapp and they like to use voice notes and groups and images)". Personas in §3 are built strictly from these quotes plus code evidence. (Demo seed identities `Khalid Al-Rashid` / `Sarah Al-Otaibi` in `prisma/seed.ts` are placeholder data, not the real principals.)
- **Zero-manual-entry capture is the hero story.** A universal token webhook (`/api/integrations/webhook`), voice-note ASR (`/api/inbox/voice`), PDF/DOCX ingestion (`/api/inbox/document`), and manual capture all flow through one pipeline: **CAPTURE → EXTRACT → EVIDENCE** (`src/lib/extract.ts`), with AI output stored as UNVERIFIED evidence pending human verification.
- **Integrity constraints are non-negotiable and mostly already decided in code:** "AI confidence is NOT verification" is enforced in schema comments and UI copy; the ledger is append-only; matches stay SUGGESTED. The public site must inherit this voice — no hype, no fabricated traction (docs/BRAND_STRATEGY.md: "Confident and precise; never hype").
- **Known gaps must not be overclaimed:** WhatsApp-direct and email-direct channels are shown as inactive in Settings (`views/settings.tsx`, `active: false`); the WhatsApp Business Cloud API webhook is documented as not connected (`docs/ROADMAP.md` §Phase 3, blocked on Meta credentials). Voice ASR *is* wired in current code (`src/app/api/inbox/voice/route.ts`), which supersedes the stale ROADMAP Phase 4 note — see §5.
- **Design system just changed under our feet:** shadcn preset `bJMSkkrY` (nova style, stone/neutral oklch palette, IBM Plex Sans, lucide icons, default radius) is confirmed in `components.json` and `src/app/globals.css`, with custom brand accents preserved: `--teal` (#36b7a0 light / #45c7b1 dark) and `--navy` (#101b2d / #0a111e).
- **Bilingual RTL is a first-class differentiator**, not a checkbox: EN/AR single dictionary (`src/lib/i18n.ts`), native `dir` switching on `<html>` (`app-shell.tsx`), IBM Plex Sans Arabic (`globals.css` line 140–142). The public site should ship the same discipline.

---

## 2. Product inventory — real capabilities (FACTS, with file references)

Everything below is verifiable in the repository today. File refs use `path → evidence`.

### 2.1 Application shell & global UX
| Capability | Evidence |
|---|---|
| 10-view product: Command Center, Inbox, Opportunities, Network, Connections, Deal Room, Action Center, Evidence, Nexora AI, Settings (sidebar EN/AR labels, mobile nav pills) | `src/components/nexora/app-shell.tsx` (NAV array) |
| ⌘K/Ctrl+K global command palette; permission-aware federated search across people, opportunities, deals, tasks, inbox | `app-shell.tsx` GlobalSearch; `src/app/api/search/route.ts` |
| Quick Capture dialog (channel select MANUAL/WHATSAPP/VOICE/DOCUMENT/EMAIL, sender, content, dedup ref) | `app-shell.tsx` QuickCaptureDialog |
| One-click partner sign-in gate (no password — session cookie; "private deployment" positioning) | `app-shell.tsx` SignInGate; `src/lib/session.ts` |
| Language toggle EN↔AR with native RTL (`document.documentElement.dir`), light/dark theme, notifications (recent captures + overdue tasks), partner switching | `app-shell.tsx` TopBar + dir effect |
| Sticky footer: "Private two-partner deployment · v1.0" | `app-shell.tsx` StickyFooter |
| Mission Control floating widget + panel (delivery/readiness state) | `src/components/mission-control/*` |

### 2.2 Capture & intelligence pipeline
| Capability | Evidence |
|---|---|
| Universal ingestion webhook authenticated by per-partner token (`nxt_…`, query or Bearer); channels MANUAL/WHATSAPP/VOICE/EMAIL/DOCUMENT; idempotent on `originalRef` (replays return the original item, `deduplicated: true`) | `src/app/api/integrations/webhook/route.ts`; token UI in `views/settings.tsx` (reveal/copy/rotate + curl recipe) |
| Voice-note ingestion: base64 audio ≤ 20 MB → ASR (`zai.audio.asr.create`) → transcript becomes preserved capture → auto-extraction | `src/app/api/inbox/voice/route.ts` |
| Document ingestion: multipart ≤ 15 MB; PDF (pdf-parse), DOCX (mammoth), txt/md/csv/json/rtf/log/vcf/yml/yaml/xml/html; scanned image PDFs explicitly NOT OCR-ready (422); 40k-char cap | `src/app/api/inbox/document/route.ts`; accept list in `views/inbox.tsx` |
| AI structured extraction: strict JSON (summary, person, opportunity, tasks, confidence 0–100), bilingual AR/EN prompt, "Never invent facts", evidence stored UNVERIFIED, retry-safe (PROCESSING → NEW on failure) | `src/lib/extract.ts`; `src/app/api/inbox/[id]/extract/route.ts`; auto-sweep + polling in `views/inbox.tsx` |
| Evidence provenance: origin AI_EXTRACTED vs USER_PROVIDED; status UNVERIFIED/VERIFIED/DISPUTED/OUTDATED; reviewer + verifiedAt; sourceRef back to original message/doc/recording; confidence is "informational only" | `prisma/schema.prisma` (Evidence model, comment "AI confidence is NOT verification"); `views/evidence.tsx` |

### 2.3 Opportunities, matching & network
| Capability | Evidence |
|---|---|
| Opportunities with categories BUYER/SELLER/INVESTOR/PARTNERSHIP/INTERMEDIARY/OTHER; structured requirements/offer; budget in integer minor units (SAR default); status/priority; PRIVATE/SHARED visibility; collaborators | `prisma/schema.prisma` (Opportunity); `views/opportunities.tsx` |
| Deterministic matching engine, 7 weighted criteria summing to 100: Category compatibility (25), Budget alignment (15), Currency (10), Location (15), Timeline (10), Both active (15), Requirements↔offer fit (10); complementary pairs BUYER↔SELLER, INVESTOR↔PARTNERSHIP, INTERMEDIARY↔INTERMEDIARY; explainable reasons + missing info + next action; matches stay SUGGESTED until human ACCEPT/DISMISS (persisted, never overwritten) | `src/app/api/matches/route.ts`; `views/connections.tsx` (ScoreRing, confidence-note banner) |
| Relationship graph: contacts, companies, relationships (kind, strength 1–5, owner-only private notes); introduction requests (target/via/status REQUESTED→MADE/ACCEPTED/DECLINED); "who can introduce me" path-finding (BFS depth ≤ 2, hops + strength) | `prisma/schema.prisma` (Relationship, Introduction); `views/network.tsx` (PathResult); `src/app/api/relationships/paths/route.ts`; `docs/ROADMAP.md` Phase 4 |

### 2.4 Deal Room & financial integrity
| Capability | Evidence |
|---|---|
| Deals with participants (LEAD | INTRODUCER | CONTRIBUTOR, integer sharePercent); commission agreements (integer percent 0–100, basis collected|earned, DRAFT/ACTIVE/SETTLED, one per deal+user); commission math from ledger sums | `prisma/schema.prisma` (Deal, DealParticipant, CommissionAgreement); `views/deal-room.tsx` (commission summary: collected/earned pool/outstanding, per-user entitled) |
| Append-only ledger: EXPECTED/EARNED/PAYMENT/ADJUSTMENT/NOTE; "Never updated, never deleted via API"; deal deletion blocked once history exists (409 per ROADMAP) | `prisma/schema.prisma` (LedgerEntry, header comment); `src/app/api/deals/[id]/ledger/route.ts`; `views/deal-room.tsx` ("immutableNote") |
| Audit log for consequential actions (create/share/capture/extract/append/verify/sign-in/AI queries) | `prisma/schema.prisma` (AuditLog); `src/lib/audit.ts`; `views/settings.tsx` audit view |

### 2.5 Tasks, AI assistant, dashboard
| Capability | Evidence |
|---|---|
| Action Center: tasks with due dates, priority, assignee; assignee-only completion | `views/action-center.tsx`; `src/app/api/tasks/route.ts` |
| Nexora AI assistant: conversational, permission-aware context; suggested prompts (intro, priority, commissions, follow-ups); disclaimer that AI confidence ≠ verification; no autonomous approvals | `views/ai.tsx`; `src/app/api/ai/route.ts`; `docs/PROJECT.md` module 9 |
| Command Center: 5 stat tiles (open opportunities, pending follow-ups, new inbox, active deals, suggested matches) + priority opportunities, overdue/due-soon tasks, recent captures, active deals, commission summary | `views/command-center.tsx`; `src/app/api/dashboard/route.ts` |

### 2.6 Mission Control (delivery verification story)
FACT: the repo contains a full delivery-verification subsystem — `McProduct`, `McArea`, `McMilestone` (status e.g. COMPLETE_VERIFIED / IMPLEMENTED_UNVERIFIED / IN_PROGRESS / BLOCKED), `McEvidence` (POC_RUN, CODE_INSPECTION, TEST_RUN, PROBE…, CURRENT/OUTDATED staleness via scopeKeys), `McVerification` ("Independent machine-run verification records — never the building agent vouching for itself"), `McReleaseGate` (incl. requiresHumanApproval), `McStatusChange`, `McActivity` (`prisma/schema.prisma` lines ~292–491; `docs/MISSION_CONTROL.md`; `prisma/seed-mission-control.ts`; `scripts/mc-unblock.ts`). This is the strongest possible "how we build" story for a Principles/Engineering section — it is real, self-instrumented quality control.

### 2.7 Design tokens (current state after preset)
FACT (`src/app/globals.css`, `components.json`, `src/app/layout.tsx`):
- shadcn style `radix-nova`, baseColor `stone`, icon library `lucide`, `rtl: false` flag (RTL handled natively at the app level).
- Neutral oklch stone palette; `--radius: 0.625rem` (default); extended radii up to `--radius-4xl`.
- Brand accents kept: `--teal` #36b7a0 (light) / #45c7b1 (dark); `--navy` #101b2d (light) / #0a111e (dark). Sign-in gate still uses legacy `#386BFF` blue in the loading splash (`page.tsx`) — palette migration is incomplete at the edges.
- Fonts: IBM Plex Sans (`--font-sans`), IBM Plex Sans Arabic (`--font-ibm-plex-arabic`, weights 400–700), Geist Mono; `html[dir="rtl"]` switches body font automatically.
- Metadata: title "NEXORA — Intelligent Business Network"; description "Connections. Intelligence. Opportunity. NEXORA turns relationships, conversations and business information into actionable commercial opportunities."; themeColor #101B2D; icon `/nexora-icon.svg` (`src/app/layout.tsx`).

### 2.8 Documented limitations (FACTS — from code/docs, must shape claims)
- Settings channel grid marks **WhatsApp-direct** and **Email-direct** as `active: false` (`views/settings.tsx` channels array); capture via those channels currently arrives through the generic webhook (n8n/Zapier/bridge per webhook docblock).
- `docs/ROADMAP.md` Phase 3: "WhatsApp Business Cloud API real webhook integration is NOT connected — requires Meta app credentials… BLOCKED on Meta credentials."
- `docs/ROADMAP.md` Phase 6 (PARTIAL): production deployment, monitoring/SLOs, backup/restore execution, E2E tests, rate limiting/CSRF/password auth all PENDING. Sign-in is passwordless partner selection — acceptable for a private two-partner deployment, and it constrains how the site may describe "accounts".
- Discrepancy to resolve: ROADMAP Phase 4 says live ASR "is not wired in this build," but `src/app/api/inbox/voice/route.ts` now calls a live ASR service (`zai.audio.asr.create`). Code supersedes the stale doc; the site may claim voice-note transcription, but the team should confirm with the founder (§10, Q3).

### 2.9 Design-system implications for the marketing team (FACT → direction)
- **Tokens are the contract.** The site must consume the same `globals.css` variables (`--background`, `--card`, `--border`, `--radius*`, `--teal`, `--navy`) so product screenshots sit seamlessly inside marketing sections; do not hard-code hex values except the two brand accents.
- **Accent discipline.** With a stone/neutral base, `--teal` is the only expressive color. Reserve it for primary CTAs, the CAPTURE→EXTRACT→EVIDENCE pipeline, and verification states; keep everything else monochrome (the convention set in §7 does exactly this).
- **Typography pairing.** IBM Plex Sans (latin) + IBM Plex Sans Arabic + Geist Mono for numerals/code (webhook URLs, ledger amounts). Marketing pages should reuse `.font-tnum` for stats and Geist Mono for the `nxt_…` token motif.
- **Motion budget.** `globals.css` already clamps animations under `prefers-reduced-motion`; marketing motion (hero pipeline animation) must degrade gracefully the same way.
- **RTL is structural, not mirrored-last-minute.** The site should render via logical properties (`ms-`/`me-`, `start-`/`end-`) exactly as the app does (`app-shell.tsx` uses `-end-0.5`, `start-1/2`); the EN/AR toggle belongs in the marketing nav from day one.
- **Dark/light parity.** Both themes exist in the app (`next-themes`, `attribute: "class"`); the site ships both, with the sign-in gate's ambient gradient mesh (`SignInGate`) as prior art for hero ambience.

---

## 3. Personas — exactly two

Built ONLY from founder facts (quoted verbatim) + code evidence. Every non-founder element is labeled **[inference]** with rationale.

> **Founder facts (authoritative):**
> - "Basem Sufan (Strong technical expertise and smart)"
> - "Ibrahem Darmosh (has a lot of strong connections and most of his connections using whatsapp and they like to use voice notes and groups and images)"

### Persona A — Basem Sufan · *The Technical Operator*
- **Source of truth:** founder quote ("strong technical expertise and smart"). Everything below marked **[inference]** is reasoned from that quote + what the product actually offers.
- **Goals [inference from product design]:** trust the data before acting on it; verify AI output quickly; automate ingestion via APIs rather than retyping; keep money math auditable.
- **Needs (code evidence):**
  - API-first capture: personal webhook token with rotate/copy + ready-made curl recipe exists precisely for a technical user (`views/settings.tsx` IntegrationsSection).
  - Evidence trails: every AI-extracted fact lands as UNVERIFIED evidence with origin, confidence, sourceRef, reviewer — a one-glance verification queue (`views/evidence.tsx`, `extract.ts`).
  - Keyboard speed: ⌘K palette, Quick Capture from any view, tabular numerals, thin scrollbars (`app-shell.tsx`, `globals.css`).
  - Deterministic, explainable systems: matching engine returns per-criterion reasons, missing info, next action — not opaque scores (`api/matches/route.ts`). Append-only ledger and audit log satisfy "smart + technical" skepticism about integrity (`schema.prisma`).
  - Mission Control: machine-run verification, release gates with human approval — engineering-grade transparency he will respect (`prisma/schema.prisma` Mc*).
- **Pains [inference — from what the product defensively solves]:** black-box AI that invents facts (product answer: "Never invent facts" prompt + UNVERIFIED-by-default); double-entry on retry (answer: `originalRef` idempotency); silent data loss (answer: preserved original content + sourceRef); unpriced floating-point money (answer: integer minor units).
- **JTBD [inference]:** "When new business information arrives through any channel, I want it captured, structured, and traceable to its source without manual entry, so that I can verify it fast and act — and prove to Ibrahem that the numbers are right."
- **Implication for the site [inference]:** give him the technical trust layer up front: pipeline diagram, idempotency, evidence model, ledger immutability, token-based integration, Principles page backed by Mission Control.

### Persona B — Ibrahem Darmosh · *The Master Connector*
- **Source of truth:** founder quote — "has a lot of strong connections and most of his connections using whatsapp and they like to use voice notes and groups and images."
- **Goals [inference from founder facts + product]:** never lose an opportunity buried in WhatsApp chatter, voice notes, group threads, or images; stay in WhatsApp and let the system do the paperwork; reach the right person through the right intermediary.
- **Needs (code evidence):**
  - WhatsApp-first capture: channel WHATSAPP exists end-to-end (InboxItem channel, channel icons, dedup refs `wa:msg:*`, webhook accepts it). Voice notes → live ASR → transcript → structured extraction with zero manual steps (`api/inbox/voice`, `extract.ts`, auto-sweep in `views/inbox.tsx`).
  - Groups/images: [inference] the universal webhook accepts any content forwarded from group contexts, and `originalRef` dedup protects against repeated forwards; **direct image ingestion is NOT yet implemented** (settings marks WhatsApp-direct inactive; no image-channel route exists) — the site must not claim image extraction (§5, §10 Q2).
  - Network leverage: introductions ("who can introduce me to X"), path-finding with hops and strength, relationship strength 1–5 — purpose-built for a connector (`views/network.tsx`, `api/relationships/paths`).
  - Commission fairness: participants (INTRODUCER role), commission agreements, append-only ledger — a connector's livelihood depends on commissions being remembered (`prisma/schema.prisma`).
  - Arabic RTL: founder's network context is Gulf/Arabic-speaking [inference]; product ships native RTL + IBM Plex Sans Arabic + Arabic contact language field.
- **Pains [inference — from what the product defensively solves]:** data entry as a tax (product answer: capture-first); lost context in chat scrollback (answer: preserved sender/content/originalRef); CRM tools built for solo admins, not two partners sharing leads (answer: PRIVATE/SHARED with server-side enforcement); deals where "who introduced whom" gets forgotten (answer: DealParticipant roles).
- **JTBD [inference]:** "When my WhatsApp network surfaces a deal lead — even as a 40-second voice note at midnight — I want it to become a tracked, matched, commission-safe opportunity without me leaving the chat."
- **Implication for the site [inference]:** lead with the WhatsApp/voice story in plain language; show a voice-note turning into a structured opportunity in one animation; bilingual EN/AR toggle on the site itself as a proof point.

### Shared context
FACT: the deployment serves exactly two principals in one organization ("Private two-partner deployment · v1.0" footer; `docs/PROJECT.md` "two business partners"). Both share a Command Center but see only PRIVATE/SHARED data they own — privacy between partners is a designed feature, not a bug. [Inference] The marketing site should present NEXORA as built by and for a partnership of principals, not as a seat-based team product.

---

## 4. Target audiences for the public site & conversion goals

**Primary audiences [inference, grounded in founder facts]:**
1. **Prospective clients & partners of the two principals** (Gulf/Saudi business context per `docs/PROJECT.md`) — people who meet NEXORA through Ibrahem's network and want to understand what the partners do and how they work. Content: what NEXORA is, the evidence-based working method, how to bring an opportunity.
2. **The principals themselves as power users** — the site is their front door; "Launch the app" must be first-class, persistent, and fast (they hit it daily). It should also make them proud to share the URL.
3. **Future prospective partners/operators** [inference] — recruiters/investors/peer operators evaluating the principals' credibility; served by the Mission-Control-backed "how we build" story.

**Conversion goals (agreed direction for the redesign):**
- **CTA 1 — "Launch the app" → `/app`** (primary, header + hero). FACT: the app root currently *is* `/`; the move to `/app` makes this a real destination link. No signup flow exists (passwordless partner gate), so the button label and expectations must match reality (§10 Q4).
- **CTA 2 — "Request access"** (secondary, hero + closing section). FACT: **no waitlist/request infrastructure exists in the repo** (no API route, no form handler). Until the founder decides the target (email address, WhatsApp deep-link, form → webhook reuse), the CTA must resolve to a clearly-labeled placeholder (§9, §10 Q5).
- **Micro-conversions [inference]:** language toggle EN/AR in site header (demonstrates the bilingual promise), scroll-depth to the Deal Room/Evidence sections, copying the principals' contact handle.

---

## 5. Facts vs Assumptions — explicit table

| # | Type | Statement | Basis |
|---|---|---|---|
| F1 | FACT | The app is a client-only SPA at `/`; no marketing page exists; no other `page.tsx`/route in `src/app` besides API routes | `src/app/page.tsx` (`ssr: false`), repo file listing |
| F2 | FACT | The platform serves exactly two principals: "Basem Sufan (Strong technical expertise and smart)" and "Ibrahem Darmosh (has a lot of strong connections and most of his connections using whatsapp and they like to use voice notes and groups and images)" | Founder statement (authoritative) |
| F3 | FACT | Quality bar: "premium SaaS"; references Stripe, Linear, Vercel, Supabase — as references, not templates | Founder statement |
| F4 | FACT | shadcn preset `bJMSkkrY` applied: nova style, stone/neutral oklch palette, IBM Plex Sans, lucide icons, default radius; custom `--teal`/`--navy` accents retained | `components.json`, `src/app/globals.css` |
| F5 | FACT | Site is bilingual EN (LTR) / AR (RTL) with IBM Plex Sans Arabic; `dir` set on `<html>` client-side | `src/lib/i18n.ts`, `app-shell.tsx`, `globals.css` |
| F6 | FACT | Ten implemented modules + matching engine + append-only ledger + evidence workflow + webhook/voice/document ingestion (details §2) | Files cited per row |
| F7 | FACT | WhatsApp-direct and Email-direct channels are inactive in Settings; WhatsApp Cloud API not connected (blocked on Meta credentials) | `views/settings.tsx` (`active: false`), `docs/ROADMAP.md` Phase 3 |
| F8 | FACT | Voice-note ASR is wired in current code (≤ 20 MB, base64, `zai.audio.asr.create`) | `src/app/api/inbox/voice/route.ts` |
| F9 | FACT | Image ingestion is not implemented (no image channel/route; document route handles PDF/DOCX/text only; scanned PDFs rejected) | `api/inbox/document/route.ts`, repo route list |
| F10 | FACT | Demo seed data uses placeholder identities "Khalid Al-Rashid"/"Sarah Al-Otaibi" (`prisma/seed.ts`, `docs/PROJECT.md`) — not the real principals | `prisma/seed.ts` |
| F11 | FACT | No waitlist/request-access backend, no pricing page, no analytics, no testimonials/logos/customers anywhere in the repo | Repo-wide inspection |
| F12 | FACT | Brand docs already forbid hype and mandate honesty ("AI confidence is not verification"); domain/trademark validation for "NEXORA" NOT performed | `docs/BRAND_STRATEGY.md` Validation Status |
| A1 | ASSUMPTION | Basem is the primary "operator" user (APIs, evidence, keyboard) and Ibrahem the primary "connector" user (WhatsApp/voice) | Founder role hints + each feature's design center; **validate with founder** |
| A2 | ASSUMPTION | Primary market is Gulf/Saudi business context; Arabic-first audiences matter for the public site | `docs/PROJECT.md` "Gulf/Saudi business context", SAR default currency |
| A3 | ASSUMPTION | Prospective clients will most often arrive via personal referral (Ibrahem's network), so the site must succeed in < 30 seconds for a warm visitor | Founder's "strong connections" + two-principal model; no traffic data exists |
| A4 | ASSUMPTION | "Launch the app → /app" and "Request access" are the right conversion goals | Task brief; no funnel data |
| A5 | ASSUMPTION | The premium-references convention set (§7) matches the principals' taste; they will not want pricing grids or faux-social-proof | Founder's "premium SaaS" + integrity rule |
| A6 | ASSUMPTION | ASR claim is safe to publish (code is live) — pending founder confirmation that the deployed environment has ASR credentials | F8 vs stale ROADMAP note |

---

## 6. Existing website assessment — structural fact

- **There is currently NO public marketing site.** The root `/` renders the full authenticated product (`src/app/page.tsx` → dynamic import of `NexoraApp`, `ssr: false`). Unauthenticated visitors see only the sign-in gate (ambient gradient, logo, taglines EN+AR, partner sign-in buttons).
- **Consequences of today's structure (facts):**
  - The HTML shell contains no product content for crawlers or social previews beyond `layout.tsx` metadata (title/description/themeColor/icon). `robots.txt` allows all bots, so the app itself is fully crawlable — undesirable for a private deployment.
  - No OG/Twitter card metadata, no structured data, no favicon-rich metadata beyond `/nexora-icon.svg`.
  - The loading splash still shows the legacy blue `#386BFF` (`page.tsx`), inconsistent with the new stone/teal tokens.
- **Redesign implication (task-mandated, structural):** create the first public face at `/` (server-rendered, crawlable, i18n-ready) and move the app to `/app`. The site becomes the only crawlable surface; `/app` should be excluded from crawlers (update `robots.txt`). OG images should use real product visuals, not stock.
- **What carries over:** the sign-in gate's bilingual tagline pair — "Connections. Intelligence. Opportunity." / "الاتصال الذي يصنع الفرص" — is established brand voice (`app-shell.tsx` SignInGate, `docs/BRAND_STRATEGY.md`) and should headline the new site.

---

## 7. Competitive conventions — industry conventions of the named references

*Framing: these are the conventional patterns of Stripe/Linear/Vercel/Supabase landing pages — the references the founder named. This is design-industry convention, NOT user research about our audience.*

| Section | Conventional pattern at these references | Applicability to NEXORA |
|---|---|---|
| Nav | Sparse top nav (Product, Docs, Customers/Pricing), persistent CTA (Sign in / Start now), subtle border on scroll | Sparse nav; persistent **Launch the app** + **Request access**; language toggle EN/AR |
| Hero | One sentence of outcome + product visual (real UI screenshot/animated mock), no stock photos; secondary CTA | Hero shows the *actual* capture→evidence flow; bilingual tagline pair |
| Social proof | Logo walls + testimonials — Stripe/Vercel/Supabase use real customers | **Not available to us** (integrity rule §9). Replace with capability metrics and a "built and verified" strip from Mission Control |
| Bento features | Dense grid of 4–9 capabilities, each with micro-visual, precise labels | Fits NEXORA's 10 modules — use real module names (Inbox, Evidence, Deal Room…) |
| How it works | 3–4 numbered steps with visuals | Natural fit: **CAPTURE → EXTRACT → EVIDENCE → MATCH → DEAL** (pipeline is real; steps map to `extract.ts`, `api/matches`, `api/deals`) |
| Integrations | Logo grid of integrations | Real story is the **universal webhook + token** (n8n/Zapier/bridges per webhook docblock); WhatsApp Cloud API is pending — show honestly as "via webhook bridge" |
| Pricing | Stripe/Supabase show tiers; Linear shows tiers; Vercel shows usage | **Do not fabricate.** No pricing exists; private two-partner deployment. Recommend omitting pricing or a single "Request access" line (§10 Q6) |
| FAQ | 4–8 questions demystifying trust/security | Real answers exist: privacy model, evidence verification, ledger immutability, bilingual RTL |
| Footer | Multi-column links, legal, social, status link | Links to real artifacts only (app, request access, docs-derived pages); add "Private deployment" line mirroring the app footer |

Cross-cutting conventions from these references: generous whitespace, muted monochrome base + one accent, tabular/mono numerals for data, keyboard-first accents (⌘K hints), dark-mode parity, subtle motion (Linear/Vercel), precise microcopy without exclamation marks (Stripe). The new stone/teal/IBM Plex system aligns; the teal accent plays the role their single accent colors play.

---

## 8. Messaging hierarchy recommendation

Order real capabilities by differentiation × audience fit (warm referral visitor; two principals). Each claim below maps to §2 evidence — nothing invented.

1. **Hero — Zero-manual capture from the channels people actually use.** WhatsApp items, voice notes → live transcription, documents (PDF/DOCX), email forwards — all through one token-secured webhook, idempotent by design. *"From voice note to structured opportunity, zero manual entry."* (F8, F6; caveat wording per F7 — "WhatsApp capture via secure webhook bridge"; direct Cloud API integration is pending.)
2. **AI extraction with a human verification spine.** Every extracted fact is stored as UNVERIFIED evidence — origin, confidence (informational only), source reference, reviewer. "AI confidence is not verification. A human must confirm." This honesty IS the premium differentiator. (F6, F12)
3. **Explainable matching engine.** Deterministic 7-criterion scoring (category, budget, currency, location, timeline, activity, requirements↔offer fit) with reasons, missing info, and a next action — never an opaque number. (F6)
4. **Deal Room with an append-only commission ledger.** Participants (LEAD/INTRODUCER/CONTRIBUTOR), integer-percent agreements, immutable financial history, full audit log. "Commissions, remembered." (F6)
5. **A network that answers "who can introduce me?"** Relationship graph, strength, BFS path-finding ≤ 2 hops, introduction workflow. Directly validates Ibrahem's way of working. (F6)
6. **Bilingual by design — English & Arabic, native RTL.** Not a translation layer: one dictionary, RTL-native layout, IBM Plex Sans Arabic. The site itself should prove it with a working EN/AR toggle. (F5)
7. **Trust strip — how we build.** Mission Control: machine-run verification, release gates with human approval, evidence with expiry. Use for the Principles/About section. (§2.6)

Tone: `docs/BRAND_STRATEGY.md` voice rules apply verbatim — confident and precise; explanations over scores; privacy spoken plainly; never hype.

---

## 9. Content integrity policy (binding for copy & design)

1. **No fabricated logos, testimonials, customer counts, traction numbers, awards, or press mentions.** FACT: none exist in the repo; inventing any violates the founder's integrity rule and `docs/BRAND_STRATEGY.md` voice.
2. **No invented metrics.** The only permissible numbers are real capability facts: 10 modules, 7 matching criteria (weights 25/15/10/15/10/15/10), ≤ 20 MB audio, ≤ 15 MB documents, ≤ 2-hop paths, append-only ledger, 2 partners. If a metric's source isn't §2, it doesn't ship.
3. **Claim-hygiene against known gaps:** say "WhatsApp capture via secure webhook bridge" — never "official WhatsApp Business API integration" (F7). Say "voice notes transcribed automatically" only after founder confirms ASR in production (A6 → §10 Q3). Never claim image extraction (F9). Never imply multi-tenant accounts or password auth (passwordless two-partner gate is current reality).
4. **Placeholders must be visually and semantically labeled** — e.g. a `<!-- PLACEHOLDER: … -->` comment in code AND an on-screen style reserved for "placeholder" content until the founder supplies real values (request-access destination §10 Q5; principals' titles/bios §10 Q1).
5. **People:** only the two founder-named principals may appear as named people. Seed identities (Khalid/Sarah) are demo data and must never appear on the site (F10). No stock photos of "customers" or "teams."
6. **Screenshots:** product visuals must be the real UI (or faithful mockups of real UI states, e.g., the Inbox extract flow). Annotate demo data as demo if visible.
7. **Arabic copy:** sourced from the existing bilingual dictionary/taglines (`i18n.ts`, BRAND_STRATEGY), reviewed by a native speaker before launch [inference on process — no reviewer exists yet].
8. **Every marketing sentence must trace to §2 evidence or a founder statement.** If a draft sentence can't be traced, delete it.

---

## 10. Open questions for the founder

1. **Principal bios:** What titles, roles, and (optionally) photos should appear for Basem Sufan and Ibrahem Darmosh? The repo's "Managing Partner / Partner, Investments" titles belong to demo seed identities (F10) — real titles needed.
2. **Images channel:** The founder's quote says connections "like to use… images" — image ingestion is not implemented (F9). Is on-site messaging about images acceptable if framed as "on the roadmap", or should images be omitted entirely from v1 copy?
3. **ASR in production:** Code wires live voice transcription (`api/inbox/voice`), but ROADMAP notes say ASR wasn't wired. Confirm the deployed environment supports it so the hero claim is safe (A6).
4. **"Launch the app" expectations:** The app has a passwordless partner sign-in gate. Should the public site clarify access ("Private deployment — the two principals sign in here"), and should `/app` be noindexed?
5. **Request-access destination:** Email address? WhatsApp deep-link (fitting Ibrahem's network)? A form that POSTs to the existing webhook (`/api/integrations/webhook` with a token — technically trivial)? Decide before build; until then the CTA ships as a labeled placeholder (§9.4).
6. **Pricing:** Omit pricing entirely (private deployment) or show a single-line "Access by request" section? No pricing model exists in the repo.
7. **Domain & name:** BRAND_STRATEGY marks NEXORA domain/trademark validation as NOT PERFORMED. Confirm before the site hard-codes the name in OG tags and metadata.
8. **Language default for the public site:** EN-first with AR toggle (mirrors app), AR-first, or geo/detect? [inference: EN-first matches current `<html lang="en">` default.]
9. **Launch scope:** Deploy readiness is PARTIAL (`docs/ROADMAP.md` Phase 6 — monitoring, backups, hardening pending). Is the public site launch gated on completing these, or does it precede production hardening?
10. **Analytics consent:** The app ships no analytics (F11). Does the founder want privacy-respecting analytics on the public site, and with which tool?

---

### Source index (read for this research)
`src/app/layout.tsx` · `src/app/page.tsx` · `src/components/nexora/app-shell.tsx` · `src/components/nexora/views/{command-center,opportunities,network,connections,deal-room,action-center,evidence,ai,settings,inbox}.tsx` · `prisma/schema.prisma` · `prisma/seed.ts` · `src/lib/extract.ts` · `src/lib/i18n.ts` · `src/app/api/{integrations/webhook,inbox/voice,inbox/document,matches}/route.ts` · `src/app/globals.css` · `components.json` · `package.json` · `public/robots.txt` · `docs/{PROJECT,BRAND_STRATEGY,ROADMAP}.md`

---

## 11. Marketing site v2 — bilingual EN/AR overhaul (this revision)

**Directive (founder):** "add arabic version", "remove technical details — make it simple and clear", "less talk more visuals", "no AI slop". The v1 site (§6–§10 above) was EN-only with engineering-flavored copy ("token-secured webhook", "append-only ledger", "UNVERIFIED by default", mono-uppercase micro strips). v2 replaces every user-facing string with plain bilingual language.

**Copy source of truth:** `src/components/marketing/copy.ts` — one bilingual dictionary ({en, ar} per string) consumed by every section via `useLang()`. No section may invent strings. Arabic is native-authored (not machine-translated), Western digits retained for numerals (matches product + Saudi business convention).

**Persona-driven copy priorities (real principals, §4):** the Connector's reality (WhatsApp groups, voice notes, images) leads the visual story: hero = Arabic WhatsApp voice note → structured opportunity; dealmaker card promises "no forms, no data entry"; voice notes get their own channel tile + how-it-works step. The Operator's reality (traceability, no black boxes) owns the "builder" card and the "you confirm first" motif.

**Claim mapping after this revision (supersedes §9 where they conflict):**
- "Images become details" — NOW TRUTHFUL: `/api/inbox/image` implements vision description + verbatim text transcription (F9 superseded by implemented code).
- "Arabic or English — turned into text automatically" — backed by `/api/inbox/voice` (ASR wired; §10 Q3 still asks the founder to confirm production behavior).
- "Scan a QR code and it's connected" — backed by the connector service (Baileys QR + pairing code).
- No traction, logos, testimonials, or invented metrics anywhere — hero/bento/day-flow sample data keeps the "Sample" tag; the stats band was REPLACED by "A day with NEXORA" (sample day, honestly labeled) because capability counts (5 channels / 7 criteria / 10 gates) read as engineering talk, contradicting the directive.
- JSON-LD updated to plain-language featureList; FAQPage mirrors the new bilingual FAQ (English strings, canonical for structured data).

**Known artifact:** full-page screenshots (and print) show below-fold sections blank because `Reveal` SSRs `opacity:0` and animates on first intersection — standard whileInView behavior; real scrolling (and Googlebot JS rendering) reveals all content. Verified section-by-section in the browser QA matrix.
