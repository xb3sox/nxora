# Task 3-b — Connector system completion (work record)

Agent: 3-b (senior full-stack engineer)
Date: session started 2026-11-16 (UTC), continuing after 3-a died mid-work.

## Scope guard
NOT touched: src/app/page.tsx, src/app/app/**, src/components/marketing/**, DESIGN-DECISIONS.md, UX-RESEARCH.md, public/robots.txt (parallel agent owns marketing site).

## Assessment findings (step 1)

### Healthy (verified, no change needed)
- mini-services/connector-service: Baileys 6.7.24 + grammY + socket.io on :3031, internal-token guard works (401 without token). Runtime model sound.
- Auth: all user-facing routes (/api/connections*, /api/inbox/*) use requireUser + owner checks; service-facing routes (/api/connections/events, /api/connections/watched) use assertInternalToken. No missing guards found.
- Shared env: NEXT_INTERNAL_SERVICE_TOKEN identical in /home/z/my-project/.env and mini-services/connector-service/.env (verified by comparison, not printed). CONNECTOR_SERVICE_URL=http://localhost:3031, service NEXORA_BASE_URL=http://localhost:3000. Both correct.
- src/lib/ai/provider.ts + triage.ts: z-ai bridge non-streaming, triage degrades gracefully (null on failure), never blocks capture.
- /api/inbox/image: cookie-authed, MIME allowlist, 10MB cap, vision best-effort, idempotent on originalRef.
- /api/integrations/webhook: token-authed (query or Bearer), channel allowlist, idempotent.
- Prisma schema: IntegrationConnection + WatchedSource (@@unique connectionId+externalId) + InboxItem.triage present; db:push already applied. DB verified clean: 0 connections, 0 sources, 0 inbox items in last 24h.
- Seeded principals: cmwicuxgy0000smf997595q6l Ibrahem Darmosh (Managing Partner), cmwicuxh00001smf9elrgbblr Basem Sufan (Founder & Technology).

### Broken / missing (being fixed in this session)
1. events route returns 404 "unknown connection" → ambiguous and noisy. Changing to 410 Gone (explicit "connection no longer exists" contract).
2. watched route same treatment (410 for unknown connection) so the service can distinguish dead ids from transient failures.
3. Service never drops dead runtimes: pushStatus / markActivity / refreshWatched / syncWhatsAppSources ignore response status; a deleted connection's runtime keeps auto-reconnecting (up to 12 attempts, each pushStatus → POST /events → 404). dev.log confirmed: "POST /api/connections/events 404" x2 for stale id + historical 500s (pre-db:push Prisma client issue, already resolved). Fix: handleNexoraGone() — on 404/410 from NEXORA, stop sockets, drop runtime from map, local warning log; reconnect loop checks runtime still registered.
4. Service has no aggregate GET /status (only /health unauth + /status/:id). Verification contract requires GET /status with token → adding auth-guarded aggregate status route.
5. GET /api/connections lacks stats → extending payload: connections count, watched sources count, messages ingested last 24h, pipeline status (pending NEW+PROCESSING count), serviceOnline.
6. src/components/nexora/views/connections.tsx is still the OLD matches view (duplicate of what Command Center already shows) → full rebuild as the Channels/connector hub.
7. i18n dict missing all connector keys → adding en+ar (native Arabic copy).

### Deliberately left alone (existing architecture, documented)
- POST /api/session accepts a bare userId (no password). Two-partner trusted deployment; the connector service relies on it as the partner's ingestion agent for cookie-authed voice/image routes. Documented in session route comments. Not changing the app-wide auth model in this task.
- MatchRow/api/matches untouched; matches still surfaced in Command Center. Old Connections view was a second matches screen; nav key "connections" is repurposed for the connector hub per task.

## Work log

### Fixes applied
1. `src/app/api/connections/events/route.ts` — unknown connectionId now answers **410 Gone** with an explicit message (was 404 "unknown connection"). Contract documented in the route comment.
2. `src/app/api/connections/watched/route.ts` — same 410 Gone contract for unknown connectionId (was 404).
3. `src/app/api/connections/route.ts` — GET payload extended with `stats`: `{ connections, watchedSources, ingested24h (WHATSAPP/TELEGRAM/VOICE channels, owner-scoped), pipeline: { pending, working } }` + existing `serviceOnline`.
4. `mini-services/connector-service/index.ts`:
   - new `postEvent()` — every event POST checks the response; **404/410 → `dropRuntime()`** (stop sockets, remove from map, local WARNING log). Transient failures keep the runtime.
   - `refreshWatched()` — 404/410 → drop runtime.
   - `markActivity()`, `syncWhatsAppSources()`, Telegram sources push — routed through `postEvent`.
   - reconnect timer already guarded by `runtimes.get(id) === rt` → a dropped runtime never restarts.
   - new **GET /status** (internal-token) aggregate route: uptime, nexoraUrl, runtimeCount, per-runtime status/qrLive/watchedSources.
5. `src/lib/i18n.ts` — ~70 new keys (en + ar, native Arabic copy) for channels, statuses, WhatsApp QR/phone flow, Telegram token flow, watched sources, service-offline honesty, toasts.
6. `src/components/nexora/views/connections.tsx` — full rebuild (was a duplicate matches screen; matches remain in Command Center + /api/matches untouched):
   - Health tiles (channels / watched chats / ingested 24h / pipeline) from the extended GET payload; pipeline tile jumps to Inbox.
   - Channel cards for WhatsApp + Telegram: StatusPill (DISCONNECTED/LINKING/CONNECTED/ERROR with pulse), lastSync, linked-as, lastError, Connect/Continue/Reconnect/Disconnect (AlertDialog confirm; session kept; ERROR recovery wipes session then relinks).
   - `WaLinkDialog`: QR from `/api/connections/[id]/qr` via socket.io room `io("/?XTransformPort=3031")` + polling fallback (3s, auto-starts if socket fails within 4s or errors), 55s expiry countdown, manual refresh, "expired — fresh one is coming" honest state; second tab "Link with phone number" → PATCH pairing code → big monospaced XXXX-XXXX + copy + 3-step instructions; live transition to a tasteful Connected confirmation (check ring, no confetti).
   - `TgLinkDialog`: BotFather 3-step helper, token input (reveal toggle), POST then watch (socket + 2s poll up to 20s) → linked panel with bot username or inline error with the bot's actual verdict (e.g. `401: Unauthorized`).
   - `SourcesCard` per CONNECTED channel: sync (GET `?sync=1` → service discovers and pushes), search filter, Switch toggles + mode Select (ALL/MENTIONS/SUMMARY) with optimistic PATCH + revert, lastMessageAt (live-bumped via socket `source-message`), GROUP/DM badges, max-h-96 scroll with custom scrollbar, provider-specific empty states (WhatsApp auto-sync note / Telegram "add bot to a group" guidance).
   - Service-down honesty: `ErrorState "Connector service is offline"` banner, Connect buttons disabled with tooltip, polling never fakes state.
   - Bilingual `makeT(lang)`, logical RTL utilities only (ms-/me-/ps-/pe-, start/end, text-start), aria labels/roles throughout, next/image for the QR data URL (no img-element lint).

### Verification results
- `bun run lint` → **PASS, zero issues** (`bunx tsc --noEmit` also clean for all connector work; only pre-existing unrelated errors remain in mini-services tsconfig scope and ui/resizable.tsx, untouched).
- Service health after restart: `GET /status` with internal token → `{"ok":true,...,"runtimeCount":0,"runtimes":[]}`; without token → 401.
- 410 contract: POST /api/connections/events with unknown id → **410**; service simulation (`/connect/whatsapp {connectionId:"gone-test-stale"}`) → runtime dropped with `WARNING: dropping runtime — watched refresh answered 410` in service.log; no retries afterwards.
- API smoke (session cookie for cmwicuxh00001smf9elrgbblr / Basem): POST /api/session 200; GET /api/connections → 200 `{connections:[...], serviceOnline:true, stats:{...}}`; POST WHATSAPP → 201 LINKING → GET /qr → 200 with real QR data URL; DELETE ?wipe=true → 200 DISCONNECTED; POST TELEGRAM with invalid token → 201 → events pipeline set row to ERROR with bot's `getMe 401` message. Test rows cleaned afterwards (DB back to 0 connections / 0 sources).
- Marketing untouched: GET / renders the marketing HTML (200), GET /app → 200. Unauth GET /api/connections → 401; unauth events POST → 401.
- Connector mini-service restarted ONLY (port 3031) after tests; :3000 dev server never touched.
- dev.log tail: no new errors (only expected 410/401 probe responses from the contract tests).

### Honest limitations
- WhatsApp QR/pairing and Telegram tokens require a real phone/bot to complete a live link; negative paths verified, positive link completion needs real credentials.
- WhatsApp DM discovery is incremental by design (Baileys 6.x): groups enumerate fully, DMs only surface while the socket is connected.
- Socket.io live updates depend on the Caddy gateway; polling fallback covers failures.
- Summary-mode digest buffers are in-memory only (flushed every 5 min or 20 messages); lost on service restart by design.
- POST /api/session accepts a bare userId — existing two-partner deployment model, documented in that route; the connector service relies on it as ingestion agent. Left as-is deliberately.

### Left for later (deliberate)
- Pre-existing `ui/resizable.tsx` type mismatch and mini-services `import.meta.dir` root-tsconfig quirk (both unrelated to connectors; each file typechecks/lints in its own scope).
- Old match-related i18n keys (matchingEngine, whyMatch, …) kept in the dict — harmless, may be reused.
- Mission Control fingerprint/scope lists may want the new connector files added at the next reconcile.
