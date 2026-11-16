# NEXORA — Security

Security posture for a private two-partner deployment, proportionate to the deployment size, aligned to OWASP practices. Controls below reflect what is actually implemented in code; limitations are stated explicitly and tracked in [PROGRESS.md](PROGRESS.md).

## 1. Authentication (implemented)

| Control | Implementation |
|---|---|
| Session mechanism | Signed-in partner identity stored in an **httpOnly** cookie `nexora_uid` (SameSite=Lax, path=/, maxAge 30 days) — `src/app/api/session/route.ts` |
| Server-side resolution | Every API route calls `requireUser()`; missing/unknown session → 401. The UI alone never grants access |
| Sign-in/audit | Sign-in records `session.signin` in the audit log |
| No password auth | Deliberate: two-partner trusted deployment (Decision D3). Revisit when opening to more users |

## 2. Authorization (implemented)

- **Visibility model**: PRIVATE = owner only; SHARED = all org partners. Enforced by `canSee()` in `src/lib/session.ts` and applied in **every** endpoint — list, detail, mutation, global search (`/api/search`), matching (`/api/matches` computes only from visible opportunities) and AI context (`/api/ai` assembles context exclusively from accessible records).
- **Existence hiding**: invisible or nonexistent records return 404 (not 403), preventing existence disclosure.
- **Indirect-leak defenses**:
  - Contact detail endpoint filters relationship edges so hidden contacts never appear by name.
  - Relationship-path BFS traverses only edges whose BOTH endpoints are visible.
  - Introduction requests require both contacts visible AND a real relationship edge (422 otherwise).
- **Least privilege (owner/assignee rules)**:
  - Owner-only edit/delete/share: contacts, companies, opportunities, deals; sharing change owner-only.
  - Assignee-only task completion/reopen; creator-or-assignee edit/delete.
  - Evidence deletion restricted to the author; verification recorded with reviewer identity.
  - Inbox items strictly owner-scoped; a partner's inbox never exposes the other partner's captures.
- **Private notes masking**: contact `notes` are removed for non-owners (`maskForViewer`), defense in depth beyond row-level scoping.
- **Deal deletion guard**: DELETE returns 409 when the ledger holds financial history — history cannot be destroyed by deleting a deal.

## 3. Input Validation (implemented)

- Manual validation with typed guards in every route; `HttpError(status, message)` mapped to JSON errors by `handleError`. Examples: required `name`/`title`/`content`, visibility must be PRIVATE|SHARED, ledger type from the allowed set, percent 0..100 and splits total ≤ 100, channel whitelist, task priority whitelist.
- Money parsing is bounded: `Math.round(parseFloat(v) × 100)`, rejected when not finite or negative.
- No schema-validation library is used (zod is installed but unused in routes); validation is hand-written and route-local. This is acceptable at current scale but must be revisited if endpoints multiply (see Limitations).

## 4. Audit Logging (implemented)

- Append-only `AuditLog` records consequential actions: session.signin, contact/company/opportunity/task/deal create/update/delete, opportunity.share/unshare, inbox.capture/status/delete/extract, ledger.append, agreement.set, evidence.create/verify/delete, introduction.request/update, match.accepted/dismissed, ai.query.
- `audit()` never breaks the primary operation (failures logged, not thrown).
- Both partners can view the shared audit trail (last 50 entries) in Settings.

## 5. Idempotency and Financial Integrity (implemented)

- Inbox capture is idempotent per `(ownerId, originalRef)`: replayed webhooks/retries return the original record with `deduplicated: true` — no duplicate records or double-counted payments.
- `LedgerEntry` is append-only: no update/delete endpoints; agreement changes are themselves appended as AGREEMENT rows; commission entitlements are computed from ledger sums at read time (`percentOf` floor on integer minor units).
- EARNED entries are rejected (409) until a commission agreement exists.

## 6. AI Controls (implemented)

- Permission-aware context: `/api/ai` builds context **only** from records the requester can see; other partner's private records never reach the AI provider.
- No fabrication: system prompt restricts business facts to provided data, requires facts vs assumptions separation, and mandates stating restricted access instead of guessing.
- No autonomous consequential actions: the assistant never approves deals or financial commitments; recommendations are next steps requiring human approval. No external side-effecting tools are exposed to the model.
- AI-extracted evidence always starts UNVERIFIED with informational confidence; human verification records reviewer + date.
- Queries are audited (`ai.query`).

## 7. Transport and Headers

- HTTPS termination is handled by the sandbox gateway (Caddy) in front of the dev server; the app itself serves plain HTTP locally. No HSTS or CSP headers are configured in the app yet.

## 8. Secrets

- No secrets in code. `DATABASE_URL` lives in `.env`; AI credentials are managed by the `z-ai-web-dev-sdk` runtime environment. AI calls are backend-only.
- `.env` and the runtime database (`db/custom.db`) are **not tracked in git** (untracked 2026-11-15; `.gitignore` covers `.env*`, `db/*.db`, `backups/`, logs and runtime artifacts).

## 9. Threats Considered and Current Handling

| Threat | Handling |
|---|---|
| Partner A reads partner B's private records | Visibility enforced server-side in every route incl. search/AI; verified both directions (docs/POC_TEST_RESULTS.md #1) |
| Indirect leak via relationships/paths/introductions | Edge filtering + BFS over visible endpoints + visible-contact requirement |
| Existence disclosure of hidden records | 404 responses, filtered edges, masked notes |
| Duplicate webhook/retry double-entry | `originalRef` idempotency on capture |
| Financial history tampering | Append-only ledger; deal delete blocked with history; agreement changes appended |
| Unauthorized financial action by AI | AI restricted to context + advisory; human approval required |
| Session theft via XSS | httpOnly cookie cannot be read by JS; React escapes output by default |
| CSRF | No CSRF token yet; **SameSite=Lax** cookie mitigates cross-site POSTs (see Limitations) |
| Brute force / abuse | Not applicable — no password auth; no public sign-up. Rate limiting still absent (Limitations) |

## 10. Backup and Recovery (implemented 2026-11-15)

- **Automated online backup**: `bun scripts/backup.ts` (npm script `db:backup`) takes a consistent snapshot with SQLite `VACUUM INTO` — safe to run while the app is live and writing.
- **Restore drill built in**: every run opens the snapshot as a fresh database, executes `PRAGMA integrity_check` and compares record counts of critical tables (users, opportunities, deals, ledger entries, contacts) against the live database. The drill must PASS (`integrity ok` + counts match) or the script exits non-zero.
- **Manifest**: each snapshot writes `backups/nexora-<timestamp>.manifest.json` (sizes, durations, integrity result, counts) for review.
- **Retention**: the newest 14 snapshots are kept; older snapshots and manifests are pruned automatically.
- **Scheduling**: daily at 03:00 Asia/Riyadh via the platform scheduler (job `nexora-daily-db-backup`).
- **Restore procedure** (verified path): stop the server → replace `db/custom.db` with the chosen snapshot from `backups/` → restart the server → `curl /api/health` must report `db.connected: true`. Because every snapshot passed `PRAGMA integrity_check` and count comparison at creation time, restore integrity is pre-verified.
- **Off-site storage is not configured yet** — snapshots live on the same host. Track before any production rollout.
- First executed run (2026-11-15): `integrity ok`, counts matched (users=2, opportunities=5, deals=2, ledgerEntries=4, contacts=8), restore drill PASSED in 9 ms.

## 11. Data Protection and PDPL Notes (Saudi Personal Data Protection Law)

Proportionate controls for personal data in the system (contact names, emails, phones, notes, voice transcriptions):

- **Access controls**: record-level visibility + owner-only private notes; partner access to the shared audit trail.
- **Retention**: no automated retention/deletion policy executed; product policy documented in Settings ("Private records stay private. Ledger entries are append-only. All access is audited."). Financial records (ledger) are intentionally retained as immutable history.
- **Deletion**: contact deletion removes the contact and its relationship edges; audit log retains the deletion event (integrity requirement). PDPL-aligned deletion workflows for all personal data are **pending** — flagged as a roadmap item.
- **Processing**: AI extraction sends message content to the model provider backend; context assembly is permission-aware. Sending partner-owned data to an external provider should be re-reviewed before any multi-org rollout.

## 12. Known Limitations (honest register)

1. **No rate limiting** on any endpoint.
2. **No CSRF token**; SameSite=Lax mitigates typical cross-site state changes, but a token (or Origin check) is advisable before multi-org exposure.
3. **No password authentication** — trusted two-partner deployment; unacceptable for any wider rollout.
4. **SQLite file permissions** rely on host filesystem access control of the sandbox; no encryption at rest.
5. **No HTTPS termination in-app**; gateway handles it locally.
6. RESOLVED during review: `GET /api/evidence` filters every row by the visibility of its subject (OPPORTUNITY/CONTACT/COMPANY via canSee; DEAL via ownership/participation; INBOX owner-scoped), and POST validates the author can see the subject before attaching — evidence attached to PRIVATE subjects is never discoverable by the other partner.
7. No security monitoring/alerting; audit log review is manual.
8. No dependency/vulnerability scanning pipeline.

Any change that touches Sections 1, 2, 5 or 6 requires human approval (AGENTS.md Section 6).
