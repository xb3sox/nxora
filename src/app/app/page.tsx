import type { Metadata } from "next";

import { AppClient } from "./app-client";

// The private NEXORA application lives at /app. It is a private, two-principal
// deployment behind a passwordless partner gate — excluded from crawlers
// (noindex here, Disallow in robots.ts, absent from sitemap.ts).
export const metadata: Metadata = {
  /* Full branded string via title.absolute — opts out of the root layout's
   * "%s · NEXORA" template (which would otherwise double the brand suffix). */
  title: {
    absolute: "NEXORA — Workspace",
  },
  description:
    "The private NEXORA workspace. Access is limited to this deployment's principals.",
  robots: {
    index: false,
    follow: false,
  },
};

/*
 * The pre-paint lang boot script lives in the root layout (lib/lang-boot.ts)
 * since D42 — rendering <script> inside this page made React 19 emit
 * "Encountered a script tag while rendering React component" on every
 * client-side navigation to /app, and the script was skipped on those navs.
 */
export default function AppPage() {
  return <AppClient />;
}
