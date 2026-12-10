import type { NextConfig } from "next";

// NOTE: the WhatsApp/Telegram connector mini-service runs separately on :3031
// (mini-services/connector-service); Next talks to it via CONNECTOR_SERVICE_URL.

const isDev = process.env.NODE_ENV !== "production";

/*
 * Content-Security-Policy (D43) — verified against the live app (curl on
 * /, /app, /api/*; agent-browser sign-in + multi-view sweep, zero console
 * violations). Shape of what the app actually loads:
 * - Scripts: same-origin bundles + INLINE scripts (Next bootstrap, the
 *   lang-boot snippet in src/app/page.tsx + src/app/app/page.tsx, JSON-LD
 *   structured data) → 'unsafe-inline' is required (nonce-based CSP would
 *   need middleware, deliberately absent in this repo). Dev-only HMR
 *   (Turbopack) needs 'unsafe-eval' — gated on NODE_ENV so production
 *   never ships it.
 * - Styles: same-origin + inline (Next runtime styles, marketing-motion CSS
 *   via dangerouslySetInnerHTML) → 'unsafe-inline'.
 * - Fonts: fully self-hosted (next/font/local → /_next/static/media/*.woff2);
 *   no Google Fonts at runtime → font-src 'self' data:.
 * - Images: all same-origin (unoptimized QR from /api/connections/[id]/qr,
 *   public/ assets incl. og.png); inbox file downloads use blob: object URLs.
 * - Connect: same-origin fetch/XHR + SSE (/api/events) and the connector
 *   socket.io joined via the same-origin gateway (io("/?XTransformPort=3031"));
 *   ws:/wss: kept for the websocket upgrade path.
 * - frame-ancestors: 'self' PLUS the Z.ai preview origins (*.space-z.ai) —
 *   the sandbox preview panel iframes this app cross-origin; a strict
 *   'self' would blank the preview. Mirrors allowedDevOrigins below.
 * - object-src 'none': no <object>/<embed> anywhere in the app.
 */
const csp = [
  "default-src 'self'",
  isDev
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    : "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' ws: wss:",
  "frame-ancestors 'self' https://*.space-z.ai",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  {
    // HSTS is meaningful once TLS terminates at the sandbox gateway (Caddy);
    // harmless on plain-HTTP local access (the header only takes effect on
    // secure transports). No `preload` deliberately — opt-in signal to the
    // preload list should be a conscious, domain-owning decision.
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    // No camera/mic/geolocation features anywhere in the app (the connector
    // reads WhatsApp QR codes from screen, not via camera capture).
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

const nextConfig: NextConfig = {
  output: "standalone",
  // `next dev` otherwise appends a managed agent-rules block to AGENTS.md on
  // every start, dirtying the constitution. The Next.js warning lives in
  // AGENTS.md as plain text instead (#49).
  agentRules: false,
  // Type errors fail the build — the manual `bunx tsc --noEmit` gate is
  // mirrored here so type errors can never reach production silently.
  reactStrictMode: false,
  // Document parsers must be required natively at runtime — bundling them
  // breaks pdfjs worker resolution inside the Next server bundle.
  serverExternalPackages: ["pdf-parse", "mammoth"],
  // The Z.ai preview iframe loads this app from *.space-z.ai origins; without
  // this allowlist Next logs a cross-origin warning for /_next/* dev assets.
  allowedDevOrigins: ["*.space-z.ai"],
  // Security headers on every route (D43). Editing this file hot-reloads the
  // dev server (framework auto-restart — expected).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        // O1 defense-in-depth (GH epic #6): the gated workspace already
        // carries <meta name="robots" content="noindex, nofollow"> (metadata
        // in src/app/app/page.tsx); this header says the same thing at the
        // HTTP layer — belt AND suspenders — because some crawlers ignore
        // meta robots and honor only response headers, and because the
        // header also covers non-HTML responses under /app (streaming
        // payloads, error pages) that never parse the meta tag.
        source: "/app/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

export default nextConfig;
