import type { NextConfig } from "next";

// NOTE: the WhatsApp/Telegram connector mini-service runs separately on :3031
// (mini-services/connector-service); Next talks to it via CONNECTOR_SERVICE_URL.
const nextConfig: NextConfig = {
  output: "standalone",
  // Type errors fail the build — the manual `bunx tsc --noEmit` gate is
  // mirrored here so type errors can never reach production silently.
  reactStrictMode: false,
  // Document parsers must be required natively at runtime — bundling them
  // breaks pdfjs worker resolution inside the Next server bundle.
  serverExternalPackages: ["pdf-parse", "mammoth"],
  // The Z.ai preview iframe loads this app from *.space-z.ai origins; without
  // this allowlist Next logs a cross-origin warning for /_next/* dev assets.
  allowedDevOrigins: ["*.space-z.ai"],
};

export default nextConfig;
