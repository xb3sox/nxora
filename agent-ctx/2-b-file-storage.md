# Task 2 — Agent B (D42 parallel group) — int-file-storage

Task ID: 2 · Agent: B · Date: 2026-11-21 · Repo: /home/z/my-project (branch main)
Milestone: int-file-storage — DOCUMENT/VOICE captures store actual files with safe, permission-checked retrieval.

## 1) Schema (additive only) — DONE

`prisma/schema.prisma`, InboxItem — 4 new nullable columns, no other changes:

```
fileName       String? // display name from the ORIGINAL upload (basename, length-capped)
fileMime       String? // stored Content-Type for retrieval
fileSizeBytes  Int?    // exact byte length of the stored original
storagePath    String? // server-internal pointer (root-relative) — never serialized to clients
```

`bun run db:push` ran EXACTLY ONCE (additive; PRAGMA table_info verified: the 4 columns exist alongside all pre-existing ones, no renames/removals), immediately followed by `bun run db:generate`. Fresh-process Prisma client round-trip verified (create with file columns → reread → delete).

## 2) Storage helper — `src/lib/capture-files.ts` (new)

- Root: `<cwd>/upload/captures/` (gitignore already covers `upload/`; verified). Env override `NEXORA_CAPTURE_DIR` for deployments with a different cwd. mkdir on demand.
- `saveCaptureFile(inboxItemId, originalName, mime, bytes)` → writes `<root>/<inboxItemId><safeExt>`; id validated `/^[A-Za-z0-9_-]{1,64}$/`, ext = last dot-segment of the ORIGINAL name, lowercased, `/^[a-z0-9]{1,10}$/` only → traversal rejected by construction (id + validated ext are the only path inputs; containment asserted anyway). Refuses empty buffers. Returns root-relative path.
- `readCaptureFile(relPath)` → Buffer | null. Double guard: (1) lexical — `path.resolve` must land strictly inside the root (absolute/`../` pointers rejected before touching the FS); (2) realpath — file and root resolved through symlinks, containment re-checked. Any failure → null (callers emit 404, never 500).
- `deleteCaptureFile(relPath)` → best-effort unlink, containment-checked, never throws (ENOENT tolerated).
- `safeExtension` / `displayFileName` (basename via both separators, control chars stripped, 180-char cap) exported helpers.
- `sniffAudioMime(bytes)` — magic-byte sniff (ID3/MPEG-sync, RIFF/WAVE, OggS, EBML/webm, ftyp/m4a, fLaC) → `{mime, ext}` | null. Used by the voice route for API callers that send no mimeType.
- `stripStoragePath(item)` — removes the disk pointer before any client serialization.

## 3) Upload wiring — decisions & policy (documented in route comments)

- **What gets stored: EVERY supported document type** (pdf, docx, txt, md, csv, json, rtf, log, vcf, yml, yaml, xml, html) — the original file is the artifact, the extraction is derived. Plain `.txt` uploads DO store their bytes. Voice stores the decoded audio bytes after the transcript is safely captured. Images unchanged (existing product decision: vision description is the record; original bytes never stored).
- **Failure policy: storage is BEST-EFFORT AFTER row creation.** Chosen (and commented) over failing before row creation: text extraction + the pipeline are the product; original-bytes retrieval is a convenience. Sequence: create row → write file → update row with the 4 columns. If the write fails → log `[nexora:document|voice] capture file storage failed (capture kept)` and continue (no file columns). If the write succeeds but the metadata update fails → the just-written file is UNLINKED again (no unreachable orphan) and the capture continues — this is exactly what happens on a stale Prisma client.
- **Idempotent replay (dedupe hit): nothing re-stored** — the dupe row (and its file) is returned as-is.
- Document route: `subject`/`senderInfo`/`fileName` now use the display-safe basename (raw name still feeds the `doc:<name>:<size>` dedupe key unchanged); text-extraction behavior untouched (same parsers, same 415/422/413 paths, same 40k truncation); `fileMime` = browser type, else per-extension map, else `application/octet-stream`. Audit meta gains `stored: boolean`.
- Voice route: additive optional body fields `fileName?`, `mimeType?` (UI now sends both). Name resolution: caller fileName > `voicefile:<name>:<size>` ref (UI format) > `voice-note` + sniffed ext. Mime: caller > sniffed > `application/octet-stream`. ASR/transcript behavior untouched. Connector-service callers (no fileName/mimeType) keep working — sniffing + ref fallback cover them.

## 4) Retrieval — `src/app/api/inbox/[id]/file/route.ts` (new GET)

- `requireUser`; load item; **not found OR not owner OR no storagePath OR unreadable file → plain 404** ("Not found") — full existence hiding, matching the privacy rules (never 403, no distinguishing body).
- Headers: original `fileName` in `Content-Disposition: attachment; filename="<ASCII-fallback>"; filename*=UTF-8''<RFC 5987>` (encodeURIComponent + `['()*]` re-escaped), `Content-Type: fileMime || application/octet-stream`, `Content-Length`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`.
- **No audit on download** — matches the existing convention (only mutations write AuditLog; no GET route audits).

## 5) Deletion hygiene — `src/app/api/inbox/[id]/route.ts`

DELETE now calls `deleteCaptureFile(item.storagePath)` after the row delete — best-effort, row deletion never fails on a missing file (pre-D42 rows have null). Audit meta gains `fileRemoved`. PATCH response now strips `storagePath`.

## 6) Response hardening (inbox API surface)

`storagePath` is stripped from EVERY client-facing InboxItem serialization: `GET /api/inbox` (list), `POST /api/inbox/document` (both 201 and dedupe paths), `POST /api/inbox/voice` (both paths), `PATCH /api/inbox/[id]`. `fileName/fileMime/fileSizeBytes` flow through for the UI.

## 7) UI — inbox detail sheet (`src/components/nexora/views/inbox.tsx`)

ONE quiet row INSIDE the existing "Original content (preserved)" muted card (after the Ref line) — not a new card, matching the D38 declutter recipe. Composition: `Download` lucide icon (muted) + `sr-only` prefix `downloadOriginalFile` + truncated original filename (`min-w-0 truncate`, `dir="auto"`) + human size at the inline end (`ms-auto`, `tnum`, muted, Arabic-Indic digits + Arabic units in AR). Button: `min-h-11` (measured 44px), `press` hover/focus recipe, spinner while in flight, disabled during download. Click fetches `/api/inbox/<id>/file` with cookie + `x-nexora-session` header (same transport as `api()` — works in cookie-blocked preview iframes, where a plain anchor would 401), then hands the blob to the browser as a named download; failures toast `fileDownloadFailed` (401 routes back to the sign-in gate). `InboxRow` (api-client.ts) gains `fileName?/fileMime?/fileSizeBytes?`.
Verified in-browser via a mocked `/api/inbox` (network route with fileName injected — the stale dev server cannot produce these rows yet): EN + AR sheets render the row, bounding box height exactly 44px, filename truncates with ellipsis, no overflow/overlap; failure toast path exercised (stale server 404s the file); VLM review of the AR screenshot: clean truncation, correct RTL layout (icon at start, size at far end), no bidi artifacts. Mock removed afterwards.

## 8) i18n keys added (both en + ar; dict parity test green)

`captureFile` (Original file / الملف الأصلي), `downloadOriginalFile` (Download the original file / تنزيل الملف الأصلي), `fileDownloadFailed` (Could not download the file / تعذّر تنزيل الملف), `unitBytes` (B / ب), `unitKb` (KB / ك.ب), `unitMb` (MB / م.ب — matches the existing "١٥ م.ب" convention). Arabic uses Arabic-Indic digits via `localDigits` in the `humanFileSize` helper; no uppercase/tracking concerns.

## 9) Tests

- `tests/e2e/capture-files.test.ts` (new, vitest API-level, helpers pattern from siblings). **LEAD MUST RUN THESE AFTER THE SERVER RESTART** (`bun run test:e2e`) — see §11 for why they cannot pass on the currently-running process. Cases (all expected green post-restart):
  1. txt upload → 201, fileName/fileMime/fileSizeBytes set, `storagePath` absent; GET file → 200 exact bytes; headers: content-type/length, `attachment` + `filename*=UTF-8''<encoded>`, nosniff, `private, no-store`; list items all lack storagePath.
  2. Real (hand-rolled, xref-correct) PDF upload → stored byte-for-byte, extraction still contains the PDF token (pdf-parse compatibility verified standalone).
  3. Arabic filename → RFC 5987 `filename*` + ASCII fallback present.
  4. Other partner's GET → plain 404 `{"error":"Not found"}`.
  5. Non-existent id → 404.
  6. Capture without a stored file → indistinguishable 404.
  7. Idempotent replay → 200 `deduplicated:true`, same id, no re-store, file still retrievable.
  8. Second partner's own upload round-trips; cross GET → 404.
  9. DELETE removes row (second DELETE 404s) AND file (disk assertion when the server runs on the same host — remote E2E_BASE degrades to API-level 404 only, logged).
  10. 15 MB cap still enforced → 413.
- Standalone validation (temp script `scripts/tmp-validate-capture-files.ts`, RUN then DELETED — not shipped): **35/35 PASS** — save/read round-trip with exact bytes; ext sanitization (`Report.PDF`→`.pdf`, `notes.tar.gz`→`.gz`, `../../etc/passwd`→``, unicode→``, >10 chars→``, no-ext→``); display-name sanitization (Windows/POSIX client paths stripped, control chars, 180 cap); traversal guards (`../../db/custom.db`→null, `/etc/passwd`→null, empty/null→null, missing→null, symlink-escape→null); saveCaptureFile refuses traversal-shaped ids and empty buffers; audio sniffing (WAV/ID3/sync-MP3/OGG/FLAC/M4A/unknown); delete hygiene (removes, idempotent, null-safe, never unlinks outside root); minimal PDF parses via pdf-parse. Plus a fresh-client DB round-trip (columns write/read, file saved/read/deleted).

## 10) Validation status

- `bunx tsc --noEmit` → 0 errors. `bun run lint` → clean. `bun run test` → 236/236 unit green (incl. i18n dict parity).
- Dev server NEVER restarted/stopped; `GET /` and `/api/health` stay 200.

## 11) Live-server stale-client symptoms (RESTART REQUIRED)

The running dev server holds the pre-push Prisma client. Observed directly (probe upload + dev.log):
- Upload returns **201 with the capture fully intact but WITHOUT the file columns** (graceful best-effort degradation — by design, no 500).
- dev.log: `[nexora:document] capture file metadata not persisted (capture kept): Error [PrismaClientValidationError]: Invalid db.inboxItem.update() invocation … Unknown argument 'fileName'. Available options are marked with ?.`
- The just-written file is correctly unlinked (no orphan; `upload/captures/` left empty).
- `GET /api/inbox/<id>/file` → 404 (no storagePath); non-existent id → 404; unauthenticated → 401; >15 MB → 413 — all guard behaviors verified working even on the stale process.
- The stale client's SELECT does not return the new columns, so the inbox UI download row cannot appear until the restart either.

**Lead actions after restart:** run `bun run test:e2e` (capture-files suite turns green), then upload any document/voice file in the UI to see the download row; optional `ls upload/captures/` to confirm files landing.

## Files changed

- `prisma/schema.prisma` (InboxItem + 4 nullable columns)
- `src/lib/capture-files.ts` (NEW — storage helper)
- `src/app/api/inbox/document/route.ts` (persist original, best-effort policy, display-name sanitization, strip storagePath)
- `src/app/api/inbox/voice/route.ts` (persist audio, optional fileName/mimeType, sniffing, strip storagePath)
- `src/app/api/inbox/[id]/file/route.ts` (NEW — owner-checked retrieval)
- `src/app/api/inbox/[id]/route.ts` (DELETE unlinks file; PATCH strips storagePath)
- `src/app/api/inbox/route.ts` (list strips storagePath)
- `src/components/nexora/views/inbox.tsx` (download row + downloadFile handler + humanFileSize)
- `src/lib/api-client.ts` (InboxRow file fields)
- `src/lib/i18n.ts` (6 new keys)
- `tests/e2e/capture-files.test.ts` (NEW)
- `agent-ctx/2-b-file-storage.md` (this record)

Not touched: docs/**, package.json, .github/**, scripts/perf-baseline.ts, scripts/** (temp validation script deleted after running), mini-services/**, tests/browser/**, other API surfaces.
