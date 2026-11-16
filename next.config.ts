import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Type errors fail the build — the manual `bunx tsc --noEmit` gate is
  // mirrored here so type errors can never reach production silently.
  reactStrictMode: false,
};

export default nextConfig;
