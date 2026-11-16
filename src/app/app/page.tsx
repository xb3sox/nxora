import type { Metadata } from "next";

import { AppClient } from "./app-client";

// The private NEXORA application lives at /app. It is a private, two-principal
// deployment behind a passwordless partner gate — excluded from crawlers.
export const metadata: Metadata = {
  title: "NEXORA — Workspace",
  description:
    "The private NEXORA workspace. Access is limited to this deployment's principals.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function AppPage() {
  return <AppClient />;
}
