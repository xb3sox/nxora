/**
 * NEXORA connector service — WhatsApp (Baileys) + Telegram (grammY) bridge.
 *
 * Independent Bun process on port 3031. It owns the live protocol sockets;
 * NEXORA (Next.js on :3000) owns the database. Every request from NEXORA
 * carries the shared internal token; every event the service reports goes
 * back through NEXORA's internal API. The service stays stateless except
 * for WhatsApp session files on disk and short-lived in-memory caches.
 *
 * Message flow (zero manual data entry):
 *   chat message -> watched-source check -> normalize -> POST to NEXORA
 *     text/caption  -> /api/integrations/webhook   (token-authed, idempotent)
 *     voice note    -> /api/inbox/voice            (ASR pipeline, cookie session)
 *     image         -> /api/inbox/image            (vision pipeline, cookie session)
 *
 * Live UI updates: socket.io emits qr / status / connected / error /
 * source-message into a room named by connectionId. Watched chats also report
 * a 'source-seen' heartbeat (chat activity, before any capture gate) and the
 * /status endpoints expose per-runtime lastEventAt so the UI can tell a live
 * pipe from a zombie row.
 */

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { chmodSync, existsSync, linkSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { Server as SocketIOServer } from 'socket.io'
import QRCode from 'qrcode'
import {
  makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  downloadContentFromMessage,
  DisconnectReason,
  type WASocket,
  type WAMessage,
  type BaileysEventMap,
} from 'baileys'
import { Bot, type Context } from 'grammy'

const PORT = 3031 // hard-coded per deployment contract; never 3000

/**
 * Development-only token (D50): a random per-install value shared with the
 * web app through a git-ignored file at the repository root. Whichever
 * process starts first creates it (owner read/write only). Same logic as
 * src/lib/dev-token.ts — this is an independent project, keep them in step.
 */
function devServiceToken(): string {
  const file = join(import.meta.dir, '..', '..', '.dev-internal-token')
  const valid = (t: string) => /^[0-9a-f]{64}$/.test(t)
  const read = () => { try { return readFileSync(file, 'utf8').trim() } catch { return '' } }
  const existing = read()
  if (valid(existing)) {
    // An existing file with wider permissions is narrowed to owner read/write (best effort).
    try { if (statSync(file).mode & 0o077) chmodSync(file, 0o600) } catch { /* best effort */ }
    return existing
  }
  // Full value to a private temp file, then hard-link into place: link() fails
  // if the target exists, so both processes agree on one token.
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  writeFileSync(tmp, randomBytes(32).toString('hex') + '\n', { mode: 0o600, flag: 'wx' })
  try { linkSync(tmp, file) } catch { /* another process won, or the file is unusable (checked below) */ }
  try { unlinkSync(tmp) } catch { /* best effort */ }
  const token = read()
  if (!valid(token)) {
    throw new Error(`${file} is not a valid dev service token — delete it and restart, or set NEXT_INTERNAL_SERVICE_TOKEN.`)
  }
  return token
}

/** Fail closed in production: refuse to boot without the env var. */
function internalServiceToken(): string {
  const token = process.env.NEXT_INTERNAL_SERVICE_TOKEN
  if (token) return token
  if (process.env.NODE_ENV === 'production') {
    throw new Error('NEXT_INTERNAL_SERVICE_TOKEN must be set in production — refusing to run without a service token.')
  }
  return devServiceToken()
}
const INTERNAL_TOKEN = internalServiceToken()
const NEXORA_URL = process.env.NEXORA_BASE_URL ?? 'http://localhost:3000'
// WhatsApp session files. Default: next to this file. Where a deploy replaces
// the project folder (a hosted publish), point CONNECTOR_SESSIONS_DIR at a
// folder that survives it, or every publish forces a new QR scan.
const SESSIONS_DIR = process.env.CONNECTOR_SESSIONS_DIR?.trim() || join(import.meta.dir, 'sessions')
const WATCHED_REFRESH_MS = 60_000
const SUMMARY_FLUSH_MS = 5 * 60_000
const SUMMARY_FLUSH_COUNT = 20
const MAX_MEDIA_BYTES = 20 * 1024 * 1024

type Provider = 'WHATSAPP' | 'TELEGRAM_BOT'
type LinkStatus = 'DISCONNECTED' | 'LINKING' | 'CONNECTED' | 'ERROR'
type SourceMode = 'ALL' | 'MENTIONS' | 'SUMMARY'

interface WatchedSource {
  externalId: string
  name: string
  type: 'GROUP' | 'DM'
  mode: SourceMode
  enabled: boolean
}

interface SummaryEntry {
  sender: string
  text: string
  at: Date
}

interface Runtime {
  connectionId: string
  provider: Provider
  status: LinkStatus
  wa?: WASocket
  tg?: Bot
  telegramToken?: string
  qrDataUrl: string | null
  qrExpiresAt: string | null
  pairingCode: string | null
  phone: string | null
  accountName: string | null
  lastError: string | null
  ownerId: string | null
  ownerName: string | null
  webhookToken: string | null
  sessionCookie: string | null
  watched: Map<string, WatchedSource>
  tgChats: Map<string, { externalId: string; name: string; type: 'GROUP' | 'DM' }>
  // Chats seen on the WhatsApp socket since connect, with an honest
  // lastMessageAt from live traffic and history sync (groups get their name
  // from groupFetchAllParticipating; DMs from pushName).
  waChats: Map<string, { name: string | null; lastMessageAt: string | null }>
  // Last time any socket event / connection update reached this runtime —
  // the honest "pipe is alive" signal surfaced through /status.
  lastEventAt: string | null
  summaries: Map<string, SummaryEntry[]>
  reconnectAttempts: number
  stopping: boolean
}

const runtimes = new Map<string, Runtime>()

/* ============================ helpers ============================ */

function log(connId: string, ...parts: unknown[]): void {
  console.log(`[conn ${connId}]`, ...parts)
}

/** Refresh the runtime's "pipe is alive" timestamp — called from every socket
 *  event / connection update so /status can answer "when did this link last
 *  see anything" honestly. */
function touchEvent(rt: Runtime): void {
  rt.lastEventAt = new Date().toISOString()
}

function authOk(req: IncomingMessage): boolean {
  // Constant-time compare with length guard (mirrors assertInternalToken in
  // NEXORA's connector-client) — plain === leaks a timing oracle.
  const header = req.headers['x-internal-token']
  const provided = Array.isArray(header) ? header[0] : header
  if (!provided) return false
  const a = Buffer.from(provided)
  const b = Buffer.from(INTERNAL_TOKEN)
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * Path-traversal guard: connectionId builds filesystem paths under
 * SESSIONS_DIR (Baileys auth state, session wipe). Reject ids that could
 * escape the directory or smuggle separators; applied wherever an id enters
 * the service (REST body, URL path, socket events).
 */
function safeConnectionId(id: string): string | null {
  // Strict allowlist: connectionIds are generated tokens ([A-Za-z0-9_-]).
  // Blocks traversal, separators, and degenerate ids like "." outright.
  if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) return null
  return id
}

/* ---------- socket-room tickets (register #8) ---------- */

/**
 * Room joins carry WhatsApp QR link credentials, so they are bound to an
 * authenticated NEXORA API call: the client first POSTs
 * /api/connections/:id/socket-ticket (session + ownership checked there) and
 * gets a short-lived (~2 min, single-use) HMAC ticket. We verify it
 * statelessly with a domain-separated digest of the shared internal token —
 * the same derivation as NEXORA's lib/socket-ticket.ts. A ticket for
 * connection A can never join connection B's room (cid pin), and replays are
 * rejected (nonce cache).
 */
function ticketKey(): Buffer {
  return createHmac('sha256', INTERNAL_TOKEN).update('connector-socket-ticket-v1').digest()
}

interface TicketPayload {
  v: 1
  cid: string
  uid: string
  exp: number
  jti: string
}

function ticketSign(body: string): string {
  return createHmac('sha256', ticketKey()).update(body).digest('base64url')
}

// Single-use enforcement: jti -> expiry. Pruned lazily; tickets live 2 min.
const usedTickets = new Map<string, number>()

function pruneUsedTickets(): void {
  if (usedTickets.size < 500) return
  const now = Date.now()
  for (const [jti, exp] of usedTickets) if (exp < now) usedTickets.delete(jti)
}

function verifyTicket(ticket: unknown, expectedConnectionId: string): { ok: true; payload: TicketPayload } | { ok: false; reason: string } {
  if (typeof ticket !== 'string') return { ok: false, reason: 'malformed' }
  const parts = ticket.split('.')
  if (parts.length !== 3 || parts[0] !== 'v1' || !parts[1] || !parts[2]) return { ok: false, reason: 'malformed' }
  let payload: TicketPayload
  try {
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as TicketPayload
  } catch {
    return { ok: false, reason: 'malformed' }
  }
  if (payload.v !== 1 || typeof payload.cid !== 'string' || typeof payload.uid !== 'string' || typeof payload.jti !== 'string') {
    return { ok: false, reason: 'malformed' }
  }
  const expected = ticketSign(parts[1])
  const given = Buffer.from(parts[2])
  const want = Buffer.from(expected)
  if (given.length !== want.length || !timingSafeEqual(given, want)) return { ok: false, reason: 'bad-signature' }
  if (Date.now() >= payload.exp) return { ok: false, reason: 'expired' }
  if (payload.cid !== expectedConnectionId) return { ok: false, reason: 'wrong-room' }
  if (usedTickets.has(payload.jti)) return { ok: false, reason: 'replayed' }
  usedTickets.set(payload.jti, payload.exp)
  pruneUsedTickets()
  return { ok: true, payload }
}

function runtimeFor(connectionId: string): Runtime {
  let rt = runtimes.get(connectionId)
  if (!rt) {
    rt = {
      connectionId,
      provider: 'WHATSAPP',
      status: 'DISCONNECTED',
      qrDataUrl: null,
      qrExpiresAt: null,
      pairingCode: null,
      phone: null,
      accountName: null,
      lastError: null,
      ownerId: null,
      ownerName: null,
      webhookToken: null,
      sessionCookie: null,
      watched: new Map(),
      tgChats: new Map(),
      waChats: new Map(),
      lastEventAt: null,
      summaries: new Map(),
      reconnectAttempts: 0,
      stopping: false,
    }
    runtimes.set(connectionId, rt)
  }
  return rt
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  if (chunks.length === 0) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>
  } catch {
    return {}
  }
}

function json(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(payload))
}

async function nexoraFetch(path: string, init?: RequestInit, timeoutMs = 15_000): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(`${NEXORA_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: { 'x-internal-token': INTERNAL_TOKEN, ...(init?.headers ?? {}) },
    })
  } finally {
    clearTimeout(timer)
  }
}

/** Push a connection-status transition to NEXORA + broadcast to the UI room. */
function pushStatus(rt: Runtime, extra?: { message?: string }): void {
  void postEvent(rt, {
    type: 'status',
    status: rt.status,
    phone: rt.phone,
    accountName: rt.accountName,
    lastError: rt.lastError,
  })

  io.to(rt.connectionId).emit('status', {
    connectionId: rt.connectionId,
    provider: rt.provider,
    status: rt.status,
    phone: rt.phone,
    accountName: rt.accountName,
    lastError: rt.lastError,
    ...extra,
  })
}

/**
 * NEXORA contract: 404/410 for a connectionId means the connection row no
 * longer exists (deleted while this service still held it in memory). Retrying
 * would only produce noise — stop every socket, forget the runtime and warn
 * locally. Anything else (500s, network errors) is transient and keeps the
 * runtime alive.
 */
function isGone(status: number): boolean {
  return status === 404 || status === 410
}

function dropRuntime(rt: Runtime, reason: string): void {
  if (runtimes.get(rt.connectionId) !== rt) return
  log(rt.connectionId, `WARNING: dropping runtime — ${reason}`)
  rt.stopping = true
  rt.status = 'DISCONNECTED'
  try { void rt.wa?.end(undefined) } catch { /* already closed */ }
  try { void rt.tg?.stop() } catch { /* already stopped */ }
  rt.wa = undefined
  rt.tg = undefined
  runtimes.delete(rt.connectionId)
}

/**
 * POST one event to NEXORA's internal callback API. Returns false when the
 * runtime was dropped because NEXORA no longer knows this connection
 * (410 Gone contract); true in every other case (including transient
 * failures, which are logged but never fatal).
 */
async function postEvent(rt: Runtime, payload: Record<string, unknown>): Promise<boolean> {
  try {
    const res = await nexoraFetch('/api/connections/events', {
      method: 'POST',
      body: JSON.stringify({ connectionId: rt.connectionId, ...payload }),
    })
    if (isGone(res.status)) {
      dropRuntime(rt, `NEXORA answered ${res.status} for a '${String(payload.type ?? 'event')}' event — connection row is gone; stopping all retries for it`)
      return false
    }
    if (!res.ok) log(rt.connectionId, `event '${String(payload.type ?? '')}' not accepted: HTTP ${res.status}`)
    return res.ok
  } catch (e) {
    log(rt.connectionId, 'event post failed:', e instanceof Error ? e.message : e)
    return true
  }
}

/** Pull the watched-source list + owner identity from NEXORA. */
async function refreshWatched(rt: Runtime): Promise<void> {
  try {
    const res = await nexoraFetch(`/api/connections/watched?connectionId=${rt.connectionId}`)
    if (isGone(res.status)) {
      dropRuntime(rt, `watched refresh answered ${res.status} — connection row is gone`)
      return
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = (await res.json()) as {
      owner: { id: string; name: string }
      webhookToken: string
      sources: WatchedSource[]
    }
    rt.ownerId = data.owner.id
    rt.ownerName = data.owner.name
    rt.webhookToken = data.webhookToken
    rt.watched = new Map(data.sources.map((s) => [s.externalId, s]))
    log(rt.connectionId, `watched sources: ${rt.watched.size} enabled`)
  } catch (e) {
    log(rt.connectionId, 'watched refresh failed:', e instanceof Error ? e.message : e)
  }
}

/**
 * Sign in to NEXORA as the connection owner and keep the session cookie for
 * cookie-authed ingestion routes (voice + image). Private two-partner
 * deployment: the service acts as the partner's ingestion agent.
 */
async function ensureSessionCookie(rt: Runtime): Promise<string | null> {
  if (rt.sessionCookie) return rt.sessionCookie
  if (!rt.ownerId) return null
  try {
    const res = await fetch(`${NEXORA_URL}/api/session`, {
      method: 'POST',
      body: JSON.stringify({ userId: rt.ownerId }),
      headers: {
        'Content-Type': 'application/json',
        // Trusted ingestion agent: the internal token replaces the partner
        // access code for this service-only sign-in path.
        'x-internal-token': INTERNAL_TOKEN,
      },
    })
    const cookies = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : [res.headers.get('set-cookie') ?? ''].filter(Boolean)
    const cookie = cookies.find((c) => c.startsWith('nexora_uid='))
    if (!cookie) return null
    rt.sessionCookie = cookie.split(';')[0]
    return rt.sessionCookie
  } catch (e) {
    log(rt.connectionId, 'session sign-in failed:', e instanceof Error ? e.message : e)
    return null
  }
}

/* ============================ ingestion bridge ============================ */

function refFor(provider: 'WHATSAPP' | 'TELEGRAM', chatId: string, msgId: string | null | undefined): string {
  return `${provider}:${chatId}:${msgId ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`
}

/** Buffer one message for SUMMARY mode; flush digests to a single capture. */
function bufferSummary(rt: Runtime, source: WatchedSource, sender: string, text: string): void {
  const list = rt.summaries.get(source.externalId) ?? []
  list.push({ sender, text, at: new Date() })
  rt.summaries.set(source.externalId, list)
  if (list.length >= SUMMARY_FLUSH_COUNT) void flushSummary(rt, source)
}

async function flushSummary(rt: Runtime, source: WatchedSource): Promise<void> {
  const list = rt.summaries.get(source.externalId)
  if (!list || list.length === 0) return
  rt.summaries.set(source.externalId, [])
  const lines = list.map((m) => `- (${m.at.toISOString().slice(11, 16)}) ${m.sender}: ${m.text}`)
  const content =
    `[Group summary — ${source.name} — ${list.length} messages]\n` + lines.join('\n')
  await forwardText(rt, source, content, `${rt.provider}:summary:${source.externalId}:${Date.now()}`, source.name)
}

/** Forward text/captions through the universal webhook (idempotent). */
async function forwardText(
  rt: Runtime,
  source: WatchedSource,
  content: string,
  originalRef: string,
  groupName: string | null,
  senderInfo?: string,
  receivedAt?: Date,
  senderRef?: string
): Promise<void> {
  if (!rt.webhookToken) return
  try {
    // Bearer header only — the webhook rejects ?token= (query strings leak
    // into access logs and proxies).
    const res = await fetch(`${NEXORA_URL}/api/integrations/webhook`, {
      method: 'POST',
      body: JSON.stringify({
        content,
        channel: rt.provider === 'WHATSAPP' ? 'WHATSAPP' : 'TELEGRAM',
        senderName: senderInfo ?? source.name,
        senderInfo,
        // Stable sender id (WA JID / TG user id) — NEXORA reconciles the
        // sender into People from it (D19). Optional for legacy callers.
        senderRef,
        subject: source.type === 'GROUP' ? groupName ?? source.name : null,
        originalRef,
        receivedAt: receivedAt ? receivedAt.toISOString() : undefined,
      }),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${rt.webhookToken}` },
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    markActivity(rt, source)
  } catch (e) {
    log(rt.connectionId, 'webhook forward failed:', e instanceof Error ? e.message : e)
  }
}

/**
 * POST to a session-authed NEXORA route with one 401 retry: D20 sessions are
 * revocable server-side, so a cached cookie can die (revocation, restart,
 * token cutover). On 401 we re-sign-in once and retry — originalRef
 * idempotency upstream makes the retry safe even if the first landed.
 *
 * The internal token rides every call: NEXORA's D45 CSRF guard exempts
 * service-authenticated mutations, while browser cookie rides require the
 * double-submit token — this identifies us as the trusted ingestion agent,
 * not a hostile page riding a cookie.
 */
async function postWithSession(
  rt: Runtime,
  path: string,
  body: Record<string, unknown>
): Promise<Response | null> {
  let cookie = await ensureSessionCookie(rt)
  if (!cookie) return null
  let res = await fetch(`${NEXORA_URL}${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'x-internal-token': INTERNAL_TOKEN },
  })
  if (res.status === 401) {
    log(rt.connectionId, `session rejected on ${path} — re-signing in once`)
    rt.sessionCookie = null
    cookie = await ensureSessionCookie(rt)
    if (!cookie) return null
    res = await fetch(`${NEXORA_URL}${path}`, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'x-internal-token': INTERNAL_TOKEN },
    })
  }
  return res
}

/** Voice-note bridge into the existing ASR pipeline. */
async function forwardVoice(
  rt: Runtime,
  source: WatchedSource,
  audioBase64: string,
  originalRef: string,
  senderName: string
): Promise<void> {
  const res = await postWithSession(rt, '/api/inbox/voice', { audioBase64, senderName, originalRef })
  if (!res) {
    log(rt.connectionId, 'voice forward skipped: no session cookie')
    return
  }
  try {
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    markActivity(rt, source)
    io.to(rt.connectionId).emit('source-message', {
      connectionId: rt.connectionId,
      externalId: source.externalId,
      name: source.name,
      kind: 'voice',
    })
  } catch (e) {
    log(rt.connectionId, 'voice forward failed:', e instanceof Error ? e.message : e)
  }
}

/** Image bridge into the vision pipeline. */
async function forwardImage(
  rt: Runtime,
  source: WatchedSource,
  imageBase64: string,
  mimeType: string,
  caption: string | null,
  originalRef: string,
  senderName: string
): Promise<void> {
  const res = await postWithSession(rt, '/api/inbox/image', {
    imageBase64,
    mimeType,
    caption,
    senderName,
    originalRef,
  })
  if (!res) {
    log(rt.connectionId, 'image forward skipped: no session cookie')
    return
  }
  try {
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    markActivity(rt, source)
    io.to(rt.connectionId).emit('source-message', {
      connectionId: rt.connectionId,
      externalId: source.externalId,
      name: source.name,
      kind: 'image',
    })
  } catch (e) {
    log(rt.connectionId, 'image forward failed:', e instanceof Error ? e.message : e)
  }
}

/** Record lastMessageAt for the source in NEXORA (lean fire-and-forget). */
function markActivity(rt: Runtime, source: WatchedSource): void {
  void postEvent(rt, {
    type: 'source-message',
    externalId: source.externalId,
    lastMessageAt: new Date().toISOString(),
  })
}

/** Resolve a chat against the watched list and decide whether to forward. */
function gateMessage(
  rt: Runtime,
  chatId: string,
  mentionedMe: boolean
): { source: WatchedSource; mode: SourceMode } | null {
  const source = rt.watched.get(chatId)
  if (!source || !source.enabled) return null
  if (source.mode === 'MENTIONS' && !mentionedMe) return null
  return { source, mode: source.mode }
}

/* ============================ WhatsApp ============================ */

async function downloadMedia(part: unknown, kind: 'image' | 'audio' | 'document'): Promise<string | null> {
  try {
    // Runtime returns a readable stream; the d.ts types it as Promise<Transform>,
    // which is async-iterable — assert the iterable shape honestly.
    const stream = (await downloadContentFromMessage(part as never, kind)) as unknown as AsyncIterable<Buffer>
    const chunks: Buffer[] = []
    let total = 0
    for await (const chunk of stream) {
      total += chunk.length
      if (total > MAX_MEDIA_BYTES) return null
      chunks.push(chunk)
    }
    return Buffer.concat(chunks).toString('base64')
  } catch {
    return null
  }
}

function mentionsMe(msg: WAMessage, ownJid: string | null): boolean {
  if (!ownJid) return false
  const mine = ownJid.split(':')[0]
  const ctx = msg.message?.extendedTextMessage?.contextInfo
  const mentioned = ctx?.mentionedJid ?? []
  return mentioned.some((j) => typeof j === 'string' && j.startsWith(`${mine}@`))
}

function textOf(msg: WAMessage): string | null {
  const m = msg.message
  if (!m) return null
  if (m.conversation) return m.conversation
  if (m.extendedTextMessage?.text) return m.extendedTextMessage.text
  if (m.imageMessage?.caption) return m.imageMessage.caption
  if (m.documentMessage?.caption) return m.documentMessage.caption
  return null
}

/**
 * Fold chat timestamps (history sync / chats.upsert) into the runtime's chat
 * map — the only place Baileys hands us "when was this chat last active"
 * (lastMessageRecvTimestamp, unix seconds). Never regresses a newer known
 * timestamp; keeps known names intact.
 */
function recordChatTimestamps(
  rt: Runtime,
  chats: Array<{ id?: string; lastMessageRecvTimestamp?: number | null }>
): void {
  for (const chat of chats) {
    const jid = chat.id
    if (!jid || jid === 'status@broadcast' || jid.endsWith('@broadcast')) continue
    const ts =
      typeof chat.lastMessageRecvTimestamp === 'number' && chat.lastMessageRecvTimestamp > 0
        ? new Date(chat.lastMessageRecvTimestamp * 1000).toISOString()
        : null
    const prev = rt.waChats.get(jid)
    if (!ts) {
      if (!prev) rt.waChats.set(jid, { name: null, lastMessageAt: null })
      continue
    }
    if (prev?.lastMessageAt && new Date(prev.lastMessageAt).getTime() >= new Date(ts).getTime()) continue
    rt.waChats.set(jid, { name: prev?.name ?? null, lastMessageAt: ts })
  }
}

function startWhatsApp(rt: Runtime): void {
  rt.stopping = false
  rt.status = 'LINKING'
  rt.qrDataUrl = null
  rt.qrExpiresAt = null
  rt.pairingCode = null
  pushStatus(rt)

  void (async () => {
    const { state, saveCreds } = await useMultiFileAuthState(join(SESSIONS_DIR, rt.connectionId))
    const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }))

    const sock: WASocket = makeWASocket({
      auth: state,
      version,
      printQRInTerminal: false,
      syncFullHistory: false,
      markOnlineOnConnect: false,
    })
    rt.wa = sock

    sock.ev.on('creds.update', () => void saveCreds())

    const onConnectionUpdate: (update: BaileysEventMap['connection.update']) => void = (update) => {
      touchEvent(rt)
      if (update.qr) {
        void QRCode.toDataURL(update.qr, { margin: 1, width: 320 })
          .then((dataUrl) => {
            rt.status = 'LINKING'
            rt.qrDataUrl = dataUrl
            rt.qrExpiresAt = new Date(Date.now() + 55_000).toISOString()
            io.to(rt.connectionId).emit('qr', {
              connectionId: rt.connectionId,
              qrDataUrl: dataUrl,
              expiresAt: rt.qrExpiresAt,
            })
            log(rt.connectionId, 'QR generated (55s window)')
          })
          .catch((e) => log(rt.connectionId, 'qr render failed:', e instanceof Error ? e.message : e))
        return
      }

      if (update.connection === 'open') {
        rt.status = 'CONNECTED'
        rt.qrDataUrl = null
        rt.qrExpiresAt = null
        rt.pairingCode = null
        rt.lastError = null
        rt.reconnectAttempts = 0
        const uid = typeof sock.user?.id === 'string' ? sock.user.id : null
        rt.phone = uid ? uid.split(':')[0] : rt.phone
        rt.accountName = sock.user?.name ?? rt.accountName
        pushStatus(rt)
        io.to(rt.connectionId).emit('connected', {
          connectionId: rt.connectionId,
          phone: rt.phone,
          accountName: rt.accountName,
        })
        void refreshWatched(rt)
        log(rt.connectionId, 'WhatsApp connected')
        return
      }

      if (update.connection === 'close') {
        const code = (update.lastDisconnect?.error as { output?: { statusCode?: number } })?.output?.statusCode
        rt.wa = undefined
        if (code === DisconnectReason.loggedOut) {
          rt.status = 'ERROR'
          rt.lastError = 'Session logged out from the phone. Delete the session and link again.'
          pushStatus(rt)
          log(rt.connectionId, 'logged out — relink required')
        } else if (rt.stopping) {
          rt.status = 'DISCONNECTED'
          pushStatus(rt)
        } else {
          // Auto-reconnect with capped backoff unless the user disconnected.
          rt.reconnectAttempts += 1
          const delay = Math.min(10_000, 1000 * rt.reconnectAttempts)
          if (rt.reconnectAttempts <= 12) {
            log(rt.connectionId, `reconnect attempt ${rt.reconnectAttempts} in ${delay}ms (code ${code})`)
            setTimeout(() => {
              if (!rt.stopping && runtimes.get(rt.connectionId) === rt) startWhatsApp(rt)
            }, delay)
          } else {
            rt.status = 'ERROR'
            rt.lastError = `Connection lost (code ${code}). Reconnect abandoned after 12 attempts.`
            pushStatus(rt)
          }
        }
      }
    }

    const onMessagesUpsert: (upsert: BaileysEventMap['messages.upsert']) => void = (upsert) => {
      touchEvent(rt)
      if (upsert.type !== 'notify') return
      for (const msg of upsert.messages) void handleWhatsAppMessage(rt, msg)
    }

    const onChatsUpsert: (chats: BaileysEventMap['chats.upsert']) => void = (chats) => {
      touchEvent(rt)
      recordChatTimestamps(rt, chats)
    }

    const onHistorySet: (history: BaileysEventMap['messaging-history.set']) => void = (history) => {
      touchEvent(rt)
      recordChatTimestamps(rt, history.chats)
    }

    sock.ev.on('connection.update', onConnectionUpdate)
    sock.ev.on('messages.upsert', onMessagesUpsert)
    sock.ev.on('chats.upsert', onChatsUpsert)
    sock.ev.on('messaging-history.set', onHistorySet)
  })().catch((e) => {
    rt.status = 'ERROR'
    rt.lastError = e instanceof Error ? e.message : String(e)
    pushStatus(rt)
    log(rt.connectionId, 'start failed:', rt.lastError)
  })
}

async function handleWhatsAppMessage(rt: Runtime, msg: WAMessage): Promise<void> {
  try {
    const chatId = msg.key.remoteJid
    if (!chatId || chatId === 'status@broadcast' || chatId.endsWith('@broadcast')) return

    const receivedAt = msg.messageTimestamp
      ? new Date(Number(msg.messageTimestamp) * 1000)
      : new Date()

    // Chat-activity heartbeat: a watched chat is "seen" the moment a message
    // arrives, BEFORE any capture gate — the last-message column reflects
    // pipe activity even when the message itself is dropped (sent from the
    // linked phone, mentions filter, disabled mode…).
    if (rt.watched.has(chatId)) {
      void postEvent(rt, { type: 'source-seen', sourceExternalId: chatId, at: new Date().toISOString() })
    }

    // Remember the chat for source discovery. DMs carry a push name; groups
    // take their subject from groupFetchAllParticipating at sync time. Both
    // keep an honest lastMessageAt from live traffic (own messages included —
    // they are still chat activity). Never regress a newer known timestamp.
    if (chatId.endsWith('@s.whatsapp.net') || chatId.endsWith('@g.us')) {
      const prev = rt.waChats.get(chatId)
      if (!prev?.lastMessageAt || new Date(prev.lastMessageAt).getTime() <= receivedAt.getTime()) {
        rt.waChats.set(chatId, {
          name: prev?.name ?? (chatId.endsWith('@s.whatsapp.net') ? msg.pushName ?? null : null),
          lastMessageAt: receivedAt.toISOString(),
        })
      }
    }

    if (msg.key.fromMe) return
    if (!msg.message) return
    const source = rt.watched.get(chatId)
    if (!source || !source.enabled) return

    const ownJid = rt.wa?.user?.id ?? null
    const mentioned = mentionsMe(msg, ownJid)
    if (source.mode === 'MENTIONS' && !mentioned) return

    const senderName =
      msg.pushName ?? (msg.key.participant ? msg.key.participant.split('@')[0] : source.name)
    const ref = refFor('WHATSAPP', chatId, msg.key.id)

    const image = msg.message.imageMessage
    if (image) {
      const b64 = await downloadMedia(image, 'image')
      if (b64) {
        await forwardImage(rt, source, b64, image.mimetype ?? 'image/jpeg', image.caption ?? null, ref, senderName)
        return
      }
    }

    const audio = msg.message.audioMessage
    if (audio && (audio.ptt || audio.mimetype?.startsWith('audio/'))) {
      const b64 = await downloadMedia(audio, 'audio')
      if (b64) {
        await forwardVoice(rt, source, b64, ref, senderName)
        return
      }
    }

    const text = textOf(msg)
    if (text) {
      if (source.mode === 'SUMMARY') {
        bufferSummary(rt, source, senderName, text)
        return
      }
      const doc = msg.message.documentMessage
      const content = doc
        ? `[document: ${doc.fileName ?? 'file'}] ${text}`
        : text
      // senderRef = the message author's stable JID (group participant, or the
      // chat partner's JID in DMs) — People reconciliation anchors on it.
      await forwardText(rt, source, content, ref, source.name, senderName, receivedAt, msg.key.participant ?? chatId)
      io.to(rt.connectionId).emit('source-message', {
        connectionId: rt.connectionId,
        externalId: source.externalId,
        name: source.name,
        kind: doc ? 'document' : 'text',
      })
    }
  } catch (e) {
    log(rt.connectionId, 'message handling failed:', e instanceof Error ? e.message : e)
  }
}

async function syncWhatsAppSources(rt: Runtime): Promise<Array<{ externalId: string; name: string; type: string }>> {
  const sock = rt.wa
  if (!sock || rt.status !== 'CONNECTED') throw new Error('WhatsApp is not connected')

  const out: Array<{ externalId: string; name: string; type: string; lastMessageAt?: string }> = []
  const emitted = new Set<string>()
  try {
    const groups = await sock.groupFetchAllParticipating()
    for (const [id, group] of Object.entries(groups)) {
      // groupFetchAllParticipating carries no timestamps — groups get an
      // honest lastMessageAt from live traffic / history sync (waChats).
      const chatTs = rt.waChats.get(id)?.lastMessageAt
      out.push({ externalId: id, name: group.subject || id, type: 'GROUP', ...(chatTs ? { lastMessageAt: chatTs } : {}) })
      emitted.add(id)
    }
  } catch (e) {
    log(rt.connectionId, 'group fetch failed:', e instanceof Error ? e.message : e)
  }

  // Direct chats: what the socket has seen since connect (Baileys 6.x does
  // not expose a full chat store here — honest, incremental discovery).
  for (const [id, chat] of rt.waChats.entries()) {
    if (emitted.has(id)) continue
    out.push({
      externalId: id,
      name: chat.name ?? id.split('@')[0],
      type: 'DM',
      ...(chat.lastMessageAt ? { lastMessageAt: chat.lastMessageAt } : {}),
    })
  }

  if (out.length > 0) {
    const accepted = await postEvent(rt, { type: 'sources', sources: out })
    if (!accepted) return []
  }
  return out
}

/* ============================ Telegram ============================ */

function telegramMentionsBot(ctx: Context, botUsername: string | undefined): boolean {
  const msg = ctx.message
  if (!msg || !botUsername) return false
  const text = msg.text ?? msg.caption ?? ''
  if (text.includes(`@${botUsername}`)) return true
  if (msg.reply_to_message?.from?.id === ctx.me.id) return true
  return false
}

async function telegramFileBase64(token: string, fileId: string): Promise<string | null> {
  try {
    const file = await fetch(`https://api.telegram.org/file/bot${token}/${fileId}`)
    if (!file.ok) return null
    const buf = Buffer.from(await file.arrayBuffer())
    if (buf.length > MAX_MEDIA_BYTES) return null
    return buf.toString('base64')
  } catch {
    return null
  }
}

function startTelegram(rt: Runtime): void {
  rt.stopping = false
  rt.status = 'LINKING'
  pushStatus(rt)

  void (async () => {
    const token = rt.telegramToken as string
    const bot = new Bot(token)
    const me = await bot.api.getMe() // validation — throws on bad token
    rt.accountName = me.username ? `@${me.username}` : (me.first_name ?? null)
    rt.status = 'CONNECTED'
    rt.lastError = null
    pushStatus(rt)
    io.to(rt.connectionId).emit('connected', {
      connectionId: rt.connectionId,
      accountName: rt.accountName,
    })
    void refreshWatched(rt)
    log(rt.connectionId, `Telegram bot connected as ${rt.accountName}`)

    bot.on('message', (ctx) => void handleTelegramMessage(rt, bot, ctx))

    bot.catch((err) => log(rt.connectionId, 'telegram error:', err.error instanceof Error ? err.error.message : err.error))

    void bot.start({ drop_pending_updates: true })
    rt.tg = bot
  })().catch((e) => {
    rt.status = 'ERROR'
    rt.lastError = e instanceof Error ? e.message : 'Telegram link failed'
    pushStatus(rt)
    log(rt.connectionId, 'telegram start failed:', rt.lastError)
  })
}

async function handleTelegramMessage(rt: Runtime, bot: Bot, ctx: Context): Promise<void> {
  try {
    const msg = ctx.message
    if (!msg || !msg.chat) return
    const chatId = String(msg.chat.id)
    const isGroup = msg.chat.type === 'group' || msg.chat.type === 'supergroup'
    const chatTitle = 'title' in msg.chat && msg.chat.title ? msg.chat.title : null
    const chatUser = 'username' in msg.chat && msg.chat.username ? `@${msg.chat.username}` : null
    const chatName = isGroup
      ? (chatTitle ?? chatId)
      : (chatUser ?? ('first_name' in msg.chat && msg.chat.first_name ? msg.chat.first_name : chatId))

    rt.tgChats.set(chatId, { externalId: chatId, name: chatName, type: isGroup ? 'GROUP' : 'DM' })

    const source = rt.watched.get(chatId)
    if (!source || !source.enabled) return

    const mentioned = telegramMentionsBot(ctx, rt.accountName ? rt.accountName.replace('@', '') : undefined)
    if (source.mode === 'MENTIONS' && !mentioned) return

    const senderName = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ') || chatName
    const receivedAt = msg.date ? new Date(msg.date * 1000) : new Date()
    const ref = refFor('TELEGRAM', chatId, String(msg.message_id))

    const voice = msg.voice ?? msg.audio ?? null
    if (voice) {
      const file = await bot.api.getFile(voice.file_id)
      if (file.file_path) {
        const b64 = await telegramFileBase64(rt.telegramToken as string, file.file_path)
        if (b64) {
          await forwardVoice(rt, source, b64, ref, senderName)
          return
        }
      }
    }

    const photo = msg.photo?.length ? msg.photo[msg.photo.length - 1] : null
    if (photo) {
      const file = await bot.api.getFile(photo.file_id)
      if (file.file_path) {
        const b64 = await telegramFileBase64(rt.telegramToken as string, file.file_path)
        if (b64) {
          await forwardImage(rt, source, b64, 'image/jpeg', msg.caption ?? null, ref, senderName)
          return
        }
      }
    }

    const text = msg.text ?? msg.caption ?? null
    if (text) {
      if (source.mode === 'SUMMARY') {
        bufferSummary(rt, source, senderName, text)
        return
      }
      // senderRef = the Telegram user id — stable across chats, unlike names.
      const senderRef = msg.from?.id ? String(msg.from.id) : undefined
      await forwardText(rt, source, text, ref, isGroup ? chatName : null, senderName, receivedAt, senderRef)
      io.to(rt.connectionId).emit('source-message', {
        connectionId: rt.connectionId,
        externalId: source.externalId,
        name: source.name,
        kind: 'text',
      })
    }
  } catch (e) {
    log(rt.connectionId, 'telegram message handling failed:', e instanceof Error ? e.message : e)
  }
}

/* ============================ HTTP + socket.io ============================ */

const httpServer = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`)
  const path = url.pathname

  try {
    if (path === '/health') {
      return json(res, 200, { ok: true, service: 'nexora-connector-service', uptimeSec: Math.round(process.uptime()) })
    }

    if (!authOk(req)) return json(res, 401, { error: 'Invalid internal service token' })

    // GET /status — aggregate service status for monitoring / verification
    // (internal token required). One row per live runtime.
    if (req.method === 'GET' && path === '/status') {
      const now = Date.now()
      const list = [...runtimes.values()].map((rt) => ({
        connectionId: rt.connectionId,
        provider: rt.provider,
        status: rt.status,
        phone: rt.phone,
        accountName: rt.accountName,
        lastError: rt.lastError,
        watchedSources: rt.watched.size,
        lastEventAt: rt.lastEventAt,
        qrLive: Boolean(rt.qrDataUrl && rt.qrExpiresAt && new Date(rt.qrExpiresAt).getTime() > now),
      }))
      return json(res, 200, {
        ok: true,
        service: 'nexora-connector-service',
        uptimeSec: Math.round(process.uptime()),
        nexoraUrl: NEXORA_URL,
        runtimeCount: list.length,
        runtimes: list,
      })
    }

    // POST /connect/whatsapp {connectionId}
    if (req.method === 'POST' && path === '/connect/whatsapp') {
      const body = await readJsonBody(req)
      const connectionId = safeConnectionId(String(body.connectionId ?? ''))
      if (!connectionId) return json(res, 400, { error: 'connectionId is required' })
      const rt = runtimeFor(connectionId)
      rt.provider = 'WHATSAPP'
      startWhatsApp(rt)
      void refreshWatched(rt)
      return json(res, 202, { ok: true, connectionId, status: 'LINKING' })
    }

    // POST /connect/whatsapp/pair {connectionId, phone}
    if (req.method === 'POST' && path === '/connect/whatsapp/pair') {
      const body = await readJsonBody(req)
      const connectionId = safeConnectionId(String(body.connectionId ?? ''))
      if (!connectionId) return json(res, 400, { error: 'connectionId is required' })
      const phone = String(body.phone ?? '').replace(/\D/g, '')
      const rt = runtimes.get(connectionId)
      if (!rt || rt.provider !== 'WHATSAPP' || !rt.wa) {
        return json(res, 409, { error: 'WhatsApp link flow is not active for this connection' })
      }
      if (!phone) return json(res, 400, { error: 'phone is required' })
      const code = await rt.wa.requestPairingCode(phone)
      rt.pairingCode = code
      rt.phone = phone
      io.to(rt.connectionId).emit('status', {
        connectionId,
        status: rt.status,
        pairingCode: code,
      })
      return json(res, 200, { pairingCode: code })
    }

    // POST /connect/telegram {connectionId, token}
    if (req.method === 'POST' && path === '/connect/telegram') {
      const body = await readJsonBody(req)
      const connectionId = safeConnectionId(String(body.connectionId ?? ''))
      const token = String(body.token ?? '')
      if (!connectionId || !token) return json(res, 400, { error: 'connectionId and token are required' })
      const rt = runtimeFor(connectionId)
      rt.provider = 'TELEGRAM_BOT'
      rt.telegramToken = token
      startTelegram(rt)
      void refreshWatched(rt)
      return json(res, 202, { ok: true, connectionId, status: rt.status })
    }

    // GET /status/:connectionId
    if (req.method === 'GET' && path.startsWith('/status/')) {
      const connectionId = safeConnectionId(decodeURIComponent(path.slice('/status/'.length)))
      if (!connectionId) return json(res, 400, { error: 'Invalid connectionId' })
      const rt = runtimes.get(connectionId)
      if (!rt) {
        return json(res, 200, {
          runtimePresent: false,
          status: 'DISCONNECTED',
          provider: null,
          qrDataUrl: null,
          qrExpiresAt: null,
          pairingCode: null,
          phone: null,
          accountName: null,
          lastError: null,
          watchedSources: 0,
          lastEventAt: null,
        })
      }
      const qrValid = rt.qrExpiresAt ? new Date(rt.qrExpiresAt) > new Date() : false
      return json(res, 200, {
        runtimePresent: true,
        status: rt.status,
        provider: rt.provider,
        qrDataUrl: qrValid ? rt.qrDataUrl : null,
        qrExpiresAt: qrValid ? rt.qrExpiresAt : null,
        pairingCode: rt.pairingCode,
        phone: rt.phone,
        accountName: rt.accountName,
        lastError: rt.lastError,
        watchedSources: rt.watched.size,
        lastEventAt: rt.lastEventAt,
      })
    }

    // POST /disconnect/:connectionId — stop sockets, keep session files.
    if (req.method === 'POST' && path.startsWith('/disconnect/')) {
      const connectionId = safeConnectionId(decodeURIComponent(path.slice('/disconnect/'.length)))
      if (!connectionId) return json(res, 400, { error: 'Invalid connectionId' })
      const rt = runtimes.get(connectionId)
      if (!rt) return json(res, 200, { ok: true, status: 'DISCONNECTED' })
      rt.stopping = true
      rt.status = 'DISCONNECTED'
      rt.qrDataUrl = null
      rt.qrExpiresAt = null
      rt.pairingCode = null
      rt.sessionCookie = null
      try { void rt.wa?.end(undefined) } catch { /* already closed */ }
      try { void rt.tg?.stop() } catch { /* already stopped */ }
      rt.wa = undefined
      rt.tg = undefined
      pushStatus(rt)
      log(connectionId, 'disconnected (session files kept)')
      return json(res, 200, { ok: true, status: rt.status })
    }

    // DELETE /session/:connectionId — wipe WhatsApp session files.
    if (req.method === 'DELETE' && path.startsWith('/session/')) {
      const connectionId = safeConnectionId(decodeURIComponent(path.slice('/session/'.length)))
      if (!connectionId) return json(res, 400, { error: 'Invalid connectionId' })
      const rt = runtimes.get(connectionId)
      if (rt) {
        rt.stopping = true
        try { void rt.wa?.end(undefined) } catch { /* already closed */ }
        rt.wa = undefined
        rt.status = 'DISCONNECTED'
        rt.lastError = null
      }
      try {
        rmSync(join(SESSIONS_DIR, connectionId), { recursive: true, force: true })
      } catch (e) {
        log(connectionId, 'session wipe failed:', e instanceof Error ? e.message : e)
        return json(res, 500, { error: 'Failed to wipe session files' })
      }
      log(connectionId, 'session files wiped')
      return json(res, 200, { ok: true, wiped: true })
    }

    // POST /sources/sync/:connectionId — discover + push sources.
    if (req.method === 'POST' && path.startsWith('/sources/sync/')) {
      const connectionId = safeConnectionId(decodeURIComponent(path.slice('/sources/sync/'.length)))
      if (!connectionId) return json(res, 400, { error: 'Invalid connectionId' })
      const rt = runtimes.get(connectionId)
      if (!rt) return json(res, 404, { error: 'No active runtime for this connection' })
      let sources: Array<{ externalId: string; name: string; type: string }> = []
      if (rt.provider === 'WHATSAPP') {
        sources = await syncWhatsAppSources(rt)
      } else {
        sources = [...rt.tgChats.values()].map((c) => ({ externalId: c.externalId, name: c.name, type: c.type }))
        if (sources.length > 0) await postEvent(rt, { type: 'sources', sources })
      }
      return json(res, 200, { ok: true, count: sources.length, sources })
    }

    // POST /internal/refresh-sources {connectionId} — NEXORA nudges a re-pull.
    if (req.method === 'POST' && path === '/internal/refresh-sources') {
      const body = await readJsonBody(req)
      const connectionId = safeConnectionId(String(body.connectionId ?? ''))
      if (!connectionId) return json(res, 400, { error: 'connectionId is required' })
      const rt = runtimes.get(connectionId)
      if (!rt) return json(res, 200, { ok: true, refreshed: false })
      void refreshWatched(rt)
      return json(res, 200, { ok: true, refreshed: true })
    }

    return json(res, 404, { error: `No route: ${req.method} ${path}` })
  } catch (e) {
    console.error('[connector]', e)
    return json(res, 500, { error: e instanceof Error ? e.message : 'Internal service error' })
  }
})

// socket.io shares the HTTP server. The client connects with the default
// socket.io path (io("/?XTransformPort=3031")), so requests land on
// "/socket.io/..." and the REST routes below stay reachable on the same port.
//
// CORS allowlist instead of a wildcard: legitimate browser clients connect
// same-origin through the Caddy gateway proxy and non-browser clients send no
// Origin header — both are always allowed. Other cross-origin browser origins
// must be listed in CONNECTOR_ALLOWED_ORIGINS (comma-separated; the default
// covers local dev and the production gateway).
const ALLOWED_ORIGINS = (process.env.CONNECTOR_ALLOWED_ORIGINS ?? 'http://localhost:3000,https://nxora.space-z.ai')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)
const io = new SocketIOServer(httpServer, {
  cors: {
    origin(origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) {
      if (!origin || ALLOWED_ORIGINS.includes(origin)) callback(null, true)
      else callback(new Error(`Origin not allowed: ${origin}`))
    },
    methods: ['GET', 'POST'],
  },
  pingTimeout: 60_000,
  pingInterval: 25_000,
})

io.on('connection', (socket) => {
  // Ticket-gated room join (register #8): the payload must carry a valid
  // single-use ticket issued by NEXORA's session-authenticated endpoint for
  // THIS connectionId. Rejections are reported back so the client can fall
  // back to its authenticated polling paths — never a silent no-op.
  socket.on('subscribe', (payload: unknown) => {
    if (typeof payload !== 'object' || payload === null) {
      socket.emit('unauthorized', { reason: 'malformed' })
      return
    }
    const { connectionId, ticket } = payload as { connectionId?: unknown; ticket?: unknown }
    if (typeof connectionId !== 'string' || !safeConnectionId(connectionId)) {
      socket.emit('unauthorized', { reason: 'malformed' })
      return
    }
    const check = verifyTicket(ticket, connectionId)
    if (!check.ok) {
      log(connectionId, `socket subscribe rejected (${check.reason})`)
      socket.emit('unauthorized', { connectionId, reason: check.reason })
      return
    }
    void socket.join(connectionId)
    log(connectionId, `socket subscribe ok (user ${check.payload.uid})`)
    const rt = runtimes.get(connectionId)
    if (rt) {
      socket.emit('status', {
        connectionId,
        provider: rt.provider,
        status: rt.status,
        phone: rt.phone,
        accountName: rt.accountName,
        lastError: rt.lastError,
      })
    }
  })
})

/* ============================ timers + boot ============================ */

// Keep the watched list warm for connected runtimes.
setInterval(() => {
  for (const rt of runtimes.values()) {
    if (rt.status === 'CONNECTED') void refreshWatched(rt)
  }
}, WATCHED_REFRESH_MS)

// Flush summary-mode digests periodically (buffer is in-memory only).
setInterval(() => {
  for (const rt of runtimes.values()) {
    for (const source of rt.watched.values()) {
      if (source.mode === 'SUMMARY' && (rt.summaries.get(source.externalId)?.length ?? 0) > 0) {
        void flushSummary(rt, source)
      }
    }
  }
}, SUMMARY_FLUSH_MS)

httpServer.listen(PORT, () => {
  console.log(`nexora-connector-service listening on :${PORT} (nexora at ${NEXORA_URL})`)
  rehydrateSessions()
})

/**
 * Boot rehydration: runtimes are in-memory only, so a service restart used to
 * kill every linked WhatsApp session while NEXORA's DB row still said
 * CONNECTED (zombie — the app now demotes those rows via /status checks, but
 * the link itself stayed dead until a human relinked). Scan SESSIONS_DIR for
 * saved Baileys auth state and re-arm each one: startWhatsApp() with existing
 * creds skips the QR flow, and pushStatus() reconciles the NEXORA row on
 * connect. Telegram bots re-register lazily on their next message poll.
 */
function rehydrateSessions(): void {
  try {
    // A fresh clone has no sessions yet (the dir is created on first link).
    if (!existsSync(SESSIONS_DIR)) return
    const ids = readdirSync(SESSIONS_DIR, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => safeConnectionId(entry.name))
      .filter((id): id is string => id !== null)
    if (ids.length === 0) return
    console.log(`[rehydrate] ${ids.length} saved WhatsApp session(s) — re-arming`)
    for (const connectionId of ids) {
      const rt = runtimeFor(connectionId)
      rt.provider = 'WHATSAPP'
      startWhatsApp(rt)
      void refreshWatched(rt)
    }
  } catch (err) {
    console.warn('[rehydrate] session scan failed:', err)
  }
}
