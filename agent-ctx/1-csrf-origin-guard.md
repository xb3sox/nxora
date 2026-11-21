# Task 1 — Origin-check CSRF hardening (D39)

Task ID: 1 (parallel with Tasks 2 and 3, which own marketing components / public/ / copy files — untouched here).
Prior records in this directory: A-bilingual-fixes.md, B-server-errors-mc-deals.md (read for i18n map history — Task B extended SERVER_ERRORS recently; this task added one key beside "Internal server error").

## Files touched (all within Task 1 scope)

- `src/lib/session.ts` — new exported `assertSameOrigin()` + one call at top of `requireUser`
- `src/app/api/session/route.ts` — same guard at top of POST (login-CSRF); import line extended
- `src/lib/i18n.ts` — one SERVER_ERRORS key added
- `docs/DECISIONS.md` — new D39 entry (after D35; the file's highest existing entry)
- `docs/SECURITY.md` — §8 secrets list, §9 CSRF row, §12 limitation #2
- `docs/ROADMAP.md` — §5 known-limitation item 3

No cookie flags, token format or permission logic changed. `.env` untouched (`NEXORA_ALLOWED_ORIGINS` is optional with a safe default). No test files added.

## CRITICAL discovery — read before touching proxy/auth headers

The task brief assumed browser Origin hostname == Host header ("compare HOSTNAMES"). That is FALSE in
this sandbox's live preview: the platform chain is browser → `https://preview-chat-<uuid>.space-z.ai`
(outer proxy) → `ws-<id>.cn-hongkong-vpc.fcapp.run` (function compute) → Caddy :81 → localhost:3000.
The outer proxy rewrites Host, so the app receives:

```
origin:  https://preview-chat-a8727d88-5536-48ac-a75a-117f23716a50.space-z.ai
referer: https://preview-chat-...space-z.ai/app
host:    ws-fb-f-b-jfcljbwtsc.cn-hongkong-vpc.fcapp.run
x-forwarded-host: ws-fb-f-b-jfcljbwtsc.cn-hongkong-vpc.fcapp.run  (also overwritten — useless)
sec-fetch-site: same-origin  (browser-set, survives the chain, NOT forgeable by JS)
```

The first implementation (hostname compare only) broke the live app: 17 consecutive
`POST /api/events/ticket 403` — the SSE refresh stream could not get tickets (diagnosed via temporary
debug logging in assertSameOrigin, since removed; evidence in dev.log lines 182-260 and the header dump).

### Resolution (shipped)

`assertSameOrigin` accepts a browser call on EITHER attestation:
1. `Sec-Fetch-Site: same-origin` (Fetch Metadata — a forbidden header JS cannot forge; handles the
   Host-rewriting chain). `cross-site` / `same-site` / `none` all reject the mutation.
2. Origin (Referer fallback) hostname == Host hostname (port-free, case-insensitive; the original design).
   Unparseable origin (e.g. `Origin: null`) → 403.

Non-browser callers (no Origin + no Referer + no Sec-Fetch-Site) pass. `NEXORA_ALLOWED_ORIGINS` pin
(when set) requires an exact serialized-origin match whenever Origin/Referer is present — Fetch Metadata
cannot bypass the pin; token-authenticated non-browser callers stay exempt.

The live browser recovered immediately after the Fetch Metadata layer landed: `POST /api/events/ticket`
returned to 200 and the SSE stream reconnected (`GET /api/events?ticket=v1... 200 in 3.0min` in dev.log).

## Helper as written (src/lib/session.ts, lines ~114-177)

```ts
export function assertSameOrigin(req: NextRequest): void {
  const method = req.method.toUpperCase()
  if (method !== 'POST' && method !== 'PATCH' && method !== 'PUT' && method !== 'DELETE') return
  const origin = req.headers.get('origin') || req.headers.get('referer') || ''
  const fetchSite = req.headers.get('sec-fetch-site')
  if (!origin && !fetchSite) return // non-browser caller (connector service, webhooks, curl)
  const pinned = process.env.NEXORA_ALLOWED_ORIGINS
    ?.split(',')
    .map(o => o.trim())
    .filter(Boolean)
  // 1) Pinned deployments: whenever an Origin/Referer is present it must
  //    exactly match one pinned origin — even a same-origin Fetch Metadata
  //    attestation cannot bypass the pin.
  if (pinned?.length) {
    if (!origin) return // token-authenticated non-browser caller — CSRF does not apply
    let url: URL
    try {
      url = new URL(origin)
    } catch {
      throw new HttpError(403, 'Cross-origin request rejected')
    }
    if (!pinned.includes(url.origin)) throw new HttpError(403, 'Cross-origin request rejected')
    return
  }
  // 2) Browser-attested same-origin (Fetch Metadata is a forbidden header —
  //    JS cannot forge it). Needed because the sandbox proxy chain rewrites
  //    Host, so a legitimate browser Origin can mismatch the Host header.
  if (fetchSite === 'same-origin') return
  // 3) Legacy/default: the Origin (or Referer fallback) hostname must equal
  //    the request's Host hostname. IPv6 literals keep their [::1] brackets;
  //    URL.hostname is already port-free and lowercased.
  if (origin) {
    let url: URL
    try {
      url = new URL(origin)
    } catch {
      throw new HttpError(403, 'Cross-origin request rejected')
    }
    const host = req.headers.get('host') ?? ''
    const requestHost = (
      host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0]
    ).toLowerCase()
    if (url.hostname.toLowerCase() === requestHost) return
    throw new HttpError(403, 'Cross-origin request rejected')
  }
  // 4) Sec-Fetch-Site present without a same-origin attestation (cross-site,
  //    same-site sibling, none) — reject the state-changing request.
  throw new HttpError(403, 'Cross-origin request rejected')
}
```

Call sites: `requireUser` (top, before `getSessionUser`) — covers all 39 mutation routes centrally; and
`POST /api/session` (top, wrapped in try/catch → `jsonError` because that handler returns responses
directly rather than throwing through `handleError`).

i18n key added beside "Internal server error" (double quotes match that file's style):
`"Cross-origin request rejected": { en: ..., ar: "طلب من مصدر غير موثوق — تم رفضه." }`

## Verification transcript (curl vs http://localhost:3000, final code)

Sign-in first (no Origin — non-browser path must pass): POST /api/session {"userId":"cmwicuxgy...","code":"nexora"} → 200, v2 token.

| # | Request | Result |
|---|---|---|
| R1 | POST /api/tasks, `x-nexora-session` token, NO Origin | 201 {task} — server-to-server intact |
| R2 | same + `Origin: https://evil.example` | 403 `{"error":"Cross-origin request rejected"}` |
| R3 | same + `Origin: http://localhost:3000` | 201 — same host passes |
| R4 | same + `Referer: https://evil.example/page` (no Origin) | 403 — referer fallback works |
| R5 | same + `Origin: null` | 403 — unparseable fails closed |
| R6 | same + `Sec-Fetch-Site: cross-site` (no Origin) | 403 |
| R7 | same + `Sec-Fetch-Site: same-site` | 403 — sibling subdomain rejected |
| R8 | same + `Sec-Fetch-Site: none` | 403 |
| R9 | same + `Sec-Fetch-Site: same-origin` (forged curl combo) | 201 — only a real browser can produce this combo; a curl forger could equally omit headers and still faces auth |
| R10 | GET /api/opportunities, token, no Origin | 200 — GET untouched |
| R11 | POST /api/integrations/webhook, no Origin, no token | 401 `{"error":"Missing webhook token"}` — its own Bearer auth (route never calls requireUser), NOT a 403 origin rejection |
| R12 | POST /api/session + evil Origin | 403 — login-CSRF guard |
| R13 | POST /api/session + `Origin: http://localhost:3000` | 200 |
| R14 | POST /api/session, no Origin | 200 |
| R15 | POST /api/session + `x-internal-token` (connector path), no Origin | 200 |
| R16 | PATCH /api/tasks/[id] + evil Origin | 403 |
| R17 | DELETE /api/tasks/[id] + evil Origin | 403 |
| R18 | DELETE test tasks, no Origin | 200 ×3; task list back to the 7-task baseline, no leftovers |

In-process sanity script (bun, throwaway, deleted after — same pattern Task B used): 31/31 cases pass,
including the pin branch (exact match / trim / default-port normalization / referer-serializes-to-origin /
wrong host / wrong scheme / pin-not-bypassed-by-fetch-metadata / non-browser-exempt) and the
sandbox case (same-origin attestation passes despite Host `ws-internal.fcapp.run` vs Origin
`preview-chat-x.space-z.ai`).

Live-app proof: `POST /api/events/ticket` 403×17 (broken interim version) → 200 after the Fetch Metadata
layer; SSE stream reconnected (`GET /api/events?ticket=... 200 in 3.0min`).

## Gates

- `bunx tsc --noEmit` → clean (exit 0)
- `bun run lint` → clean (exit 0)
- dev.log → healthy; the only 403s are intentional (evil-origin test cases + the pre-fix interim period)
- Debug logging used for diagnosis was fully removed; throwaway sanity script deleted

## Doc diffs summary

- DECISIONS.md: new `## D39 — Origin-check CSRF hardening (same-origin guard on state-changing requests)`
  (Status/Context/Decision/Consequences) — records the SameSite=None sandbox constraint, the Host-rewrite
  discovery with evidence, the two-attestation decision, the pin, and the honest "not a full CSRF token"
  boundary (token-based CSRF still advisable before multi-user/multi-org).
- SECURITY.md: §8 adds `NEXORA_ALLOWED_ORIGINS` (optional pin, unset = same-origin attestation rule);
  §9 CSRF row now "Same-origin guard on all state-changing routes (D39): `Sec-Fetch-Site: same-origin`
  attestation or Origin/Referer-vs-Host hostname match; `NEXORA_ALLOWED_ORIGINS` pin optional;
  non-browser callers pass by absence — token-based CSRF remains advisable before multi-org exposure";
  §12 #2 updated accordingly.
- ROADMAP.md: §5 item 3 — origin-check half shipped (D39), CSRF-token half explicitly still open.

## Notes for other agents / orchestrator

- If any future route adds a mutation handler, routing it through `requireUser` inherits the guard for
  free; only anonymous mutation gates (like the sign-in POST) need their own `assertSameOrigin(req)` call.
- Handlers that return responses directly (no try/catch + handleError) must catch the HttpError
  themselves, as done in session/route.ts.
- DELETE /api/session (sign-out) does NOT carry the guard — left as-is per task scope (sign-out CSRF is
  a nuisance, not a data-integrity risk; requireUser-based routes are all covered).
