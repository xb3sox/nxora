"use client";

import { serverMessage, CSRF_ERROR, type Lang } from "@/lib/i18n";
import { useNexora } from "@/lib/store";
import type { HarajFit } from "@/lib/listings/rank";

/**
 * Typed fetch wrapper. Cookie-based session with a localStorage-token fallback
 * (sent via x-nexora-session) for embedded contexts that block cookies.
 * JSON in/out; consistent errors.
 *
 * D45 CSRF: every mutating request also echoes the session-bound double-submit
 * token (x-csrf-token), learned from GET /api/session and held in the Zustand
 * session store (in-memory). A 403 CSRF rejection self-heals ONCE: re-fetch
 * the session for a fresh token and retry — only a second failure surfaces.
 */

const TOKEN_KEY = "nexora_session_token";

/** UI language for error localization — the shared `nexora-lang` key is the
 *  single language source (marketing + app both read/write it; see store.ts). */
function currentLang(): Lang {
  if (typeof window === "undefined") return "en";
  try {
    return window.localStorage.getItem("nexora-lang") === "ar" ? "ar" : "en";
  } catch {
    return "en";
  }
}

export function getSessionToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setSessionToken(token: string) {
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* storage unavailable — cookie transport still applies */
  }
}

export function clearSessionToken() {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* noop */
  }
}

/** The four methods the server's CSRF guard covers (mirrors session.ts). */
function isMutating(method?: string): boolean {
  const m = (method ?? "GET").toUpperCase();
  return m === "POST" || m === "PUT" || m === "PATCH" || m === "DELETE";
}

/**
 * Session + CSRF transport headers. The session token rides every request
 * (cookie-blocked embedded contexts); the CSRF token rides only mutations —
 * GETs are exempt server-side and the sign-in POST has no session yet.
 */
function authHeaders(method?: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const token = typeof window !== "undefined" ? getSessionToken() : null;
  if (token) headers["x-nexora-session"] = token;
  if (isMutating(method)) {
    const csrf = useNexora.getState().csrfToken;
    if (csrf) headers["x-csrf-token"] = csrf;
  }
  return headers;
}

/**
 * D45 self-heal: re-fetch GET /api/session and adopt its fresh csrfToken.
 * Returns the new token, or null when the session itself is gone (the caller
 * then surfaces the original error; the 401 broadcast handles sign-out).
 */
async function refreshCsrfToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  try {
    const res = await fetch("/api/session", {
      credentials: "include",
      headers: { accept: "application/json", ...authHeaders() },
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as { csrfToken?: string | null };
    if (!data.csrfToken) return null;
    useNexora.getState().setCsrfToken(data.csrfToken);
    return data.csrfToken;
  } catch {
    return null;
  }
}

/** Normalize any HeadersInit flavor into a plain record (for merging). */
function headersToRecord(h: RequestInit["headers"] | undefined): Record<string, string> {
  if (!h) return {};
  if (h instanceof Headers) return Object.fromEntries(h.entries());
  if (Array.isArray(h)) return Object.fromEntries(h);
  return { ...h };
}

/**
 * Raw-fetch transport with the SAME session/CSRF contract as api() — for call
 * sites that need the Response itself (the AI token stream) or send FormData
 * bodies (multipart uploads): attaches x-nexora-session + x-csrf-token on
 * mutations, sends credentials, and applies the one-shot 403-csrf self-heal
 * retry. Returns the raw Response.
 */
export async function fetchWithSession(path: string, init: RequestInit = {}): Promise<Response> {
  const baseHeaders = headersToRecord(init.headers);
  const send = (): Promise<Response> =>
    fetch(path, {
      ...init,
      credentials: "include",
      headers: { ...baseHeaders, ...authHeaders(init.method) },
    });
  let res = await send();
  if (res.status === 403 && isMutating(init.method)) {
    const data = (await res.clone().json().catch(() => ({}))) as { error?: string };
    if (data.error === CSRF_ERROR) {
      // The stored token went stale (session switched in another tab, secret
      // rotated, reload race) — refresh it and retry exactly once.
      const fresh = await refreshCsrfToken();
      if (fresh) res = await send();
    }
  }
  return res;
}

export async function api<T = unknown>(
  path: string,
  init?: RequestInit & { json?: unknown }
): Promise<T> {
  const { json, ...rest } = init ?? {}
  const res = await fetchWithSession(path, {
    ...rest,
    headers: {
      ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(rest.headers ?? {}),
    },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    // A 401 anywhere means the session cookie is missing/expired. Broadcast so
    // the shell can return to the sign-in gate instead of showing a half-loaded
    // authenticated UI with failing data everywhere.
    if (res.status === 401 && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("nexora:unauthorized"))
    }
    // Known server strings + the "Request failed (N)" pattern reach AR users in
    // Arabic (serverMessage); unknown messages pass through unchanged.
    throw new Error(serverMessage((data as { error?: string }).error || `Request failed (${res.status})`, currentLang()))
  }
  return data as T
}

export interface Person {
  id: string
  name: string
  /** Arabic mirror (D23) — biText picks it for AR views when present. */
  nameAr?: string | null
  title?: string | null
  titleAr?: string | null
  email?: string | null
  phone?: string | null
  city?: string | null
  tags: string
  /** Merge provenance — former names of contacts folded into this record (JSON string array). */
  aliases?: string | null
  notes?: string | null
  notesAr?: string | null
  companyId?: string | null
  company?: { id: string; name: string; nameAr?: string | null } | null
  language: string
  ownerId: string
  owner?: { id: string; name: string; nameAr?: string | null; hue: number }
  visibility: "PRIVATE" | "SHARED"
  updatedAt: string
  createdAt: string
  /** Semantic last activity (register #12): newest of the requesting user's own
   *  captures from this person, their visible opportunities, and the record edit. */
  lastActivityAt?: string | null
  lastActivityKind?: 'capture' | 'opportunity' | 'edit' | null
  /** Linked-record counts (requesting user's own captures / visible opportunities / own tasks). */
  captureCount?: number | null
  opportunityCount?: number | null
  taskCount?: number | null
}

export interface CompanyRow {
  id: string
  name: string
  nameAr?: string | null
  industry?: string | null
  location?: string | null
  website?: string | null
  ownerId: string
  owner?: { id: string; name: string; nameAr?: string | null; hue: number }
  visibility: string
  contacts: Array<{ id: string; name: string; nameAr?: string | null; title?: string | null; titleAr?: string | null; visibility: string; ownerId: string }>
}

export interface Opportunity {
  id: string
  title: string
  titleAr?: string | null
  category: string
  description?: string | null
  descriptionAr?: string | null
  requirements?: string | null
  requirementsAr?: string | null
  offer?: string | null
  offerAr?: string | null
  budgetCents?: number | null
  currency: string
  location?: string | null
  timeline?: string | null
  status: string
  priority: string
  source?: string | null
  ownerId: string
  owner?: { id: string; name: string; nameAr?: string | null; hue: number }
  visibility: "PRIVATE" | "SHARED"
  contactId?: string | null
  /** `phone` is sent by GET /api/matches only (the one-tap message, D69). */
  contact?: { id: string; name: string; nameAr?: string | null; phone?: string | null } | null
  collaborators?: Array<{ userId: string; role: string }>
  updatedAt: string
  createdAt: string
}

export interface InboxRow {
  id: string
  channel: "MANUAL" | "WHATSAPP" | "TELEGRAM" | "VOICE" | "EMAIL" | "DOCUMENT"
  senderName: string
  senderNameAr?: string | null
  senderInfo?: string | null
  subject?: string | null
  subjectAr?: string | null
  content: string
  contentAr?: string | null
  originalRef?: string | null
  status: "NEW" | "PROCESSING" | "PROCESSED" | "ARCHIVED"
  contactId?: string | null
  contact?: { id: string; name: string; nameAr?: string | null } | null
  ownerId: string
  receivedAt: string
  /** True when the capture's AI-extracted evidence carries a human VERIFIED verdict. */
  verified?: boolean
  /** Stored original file (D42 int-file-storage) — present when the capture
   *  kept its binary (document/voice uploads). The download affordance in the
   *  inbox detail sheet appears only when fileName is set. */
  fileName?: string | null
  fileMime?: string | null
  fileSizeBytes?: number | null
}

export interface EvidenceRow {
  id: string
  subjectType: string
  subjectId: string
  kind: string
  content: string
  contentAr?: string | null
  sourceRef?: string | null
  origin: "AI_EXTRACTED" | "USER_PROVIDED"
  status: "UNVERIFIED" | "VERIFIED" | "DISPUTED" | "OUTDATED"
  confidence?: number | null
  reviewerId?: string | null
  verifiedAt?: string | null
  createdBy: string
  createdAt: string
}

export interface TaskRow {
  id: string
  title: string
  titleAr?: string | null
  notes?: string | null
  dueAt?: string | null
  status: "OPEN" | "DONE"
  priority: string
  assigneeId: string
  createdById: string
  relatedType?: string | null
  relatedId?: string | null
  /** Title of the linked opportunity (resolved server-side for OPPORTUNITY links). */
  relatedTitle?: string | null
  /** Arabic mirror of the linked opportunity's title, when one exists. */
  relatedTitleAr?: string | null
  createdAt: string
  completedAt?: string | null
}

/** A localizable string from the matching engine: structured key + params,
 *  or the legacy pre-rendered English string (pre-structure persisted rows). */
type MatchText = string | { key: string; params?: Record<string, string | number> }

/** Match criterion: structured (key + detail template) or legacy English shape. */
interface MatchCriterion {
  key?: string
  name?: string
  weight: number
  matched: boolean
  detail: MatchText
}

export interface MatchRow {
  a: Opportunity
  b: Opportunity
  score: number
  reasons: MatchCriterion[]
  missing: MatchText[]
  action: MatchText
  haraj?: HarajFit | null
}

/** A persisted match row for ONE opportunity (GET /api/matches?opportunityId=) —
 *  carries the decision status (SUGGESTED | ACCEPTED) unlike the computed queue. */
export interface ScopedMatchRow {
  a: Opportunity
  b: Opportunity
  score: number
  status: "SUGGESTED" | "ACCEPTED"
  reasons: MatchCriterion[]
  missing: MatchText[]
  /** Set when one side is a Haraj ad (D69): what the best-first order and the reason line are made of. */
  haraj?: HarajFit | null
  /** What a partner recorded about the outreach (D72): SENT | INTERESTED | NOT_INTERESTED, null when nothing. */
  outreach?: string | null
  outreachAt?: string | null
}

export interface LedgerRow {
  id: string
  dealId: string
  type: "EXPECTED" | "EARNED" | "PAYMENT" | "PAYOUT" | "ADJUSTMENT" | "NOTE" | "AGREEMENT"
  amountCents: number
  currency: string
  note?: string | null
  noteAr?: string | null
  actorId: string
  actor?: { id: string; name: string; nameAr?: string | null }
  createdAt: string
}

export interface DealRow {
  id: string
  title: string
  titleAr?: string | null
  opportunityId?: string | null
  opportunity?: { id: string; title: string; titleAr?: string | null } | null
  ownerId: string
  owner?: { id: string; name: string; nameAr?: string | null; hue: number }
  counterparty?: string | null
  counterpartyAr?: string | null
  valueCents: number
  currency: string
  status: "ACTIVE" | "WON" | "SETTLED" | "LOST"
  createdAt: string
  closedAt?: string | null
  participants: Array<{ id: string; userId: string; role: string; sharePercent: number; user: { id: string; name: string; nameAr?: string | null; hue: number } }>
  agreements: Array<{ id: string; userId: string; percent: number; basis: string; status: string; user: { id: string; name: string; nameAr?: string | null; hue: number } }>
  ledger: LedgerRow[]
}

export interface IntroRow {
  id: string
  fromUserId: string
  targetContactId: string
  target?: { id: string; name: string; nameAr?: string | null; title?: string | null; titleAr?: string | null; company?: { name: string; nameAr?: string | null } | null }
  viaContactId: string
  via?: { id: string; name: string; nameAr?: string | null; title?: string | null; titleAr?: string | null; company?: { name: string; nameAr?: string | null } | null }
  message?: string | null
  messageAr?: string | null
  status: string
  createdAt: string
}
