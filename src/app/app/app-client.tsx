"use client";

import dynamic from "next/dynamic";

// The NEXORA single-page application. Client-only: session, i18n direction
// and theming resolve on the client to avoid hydration mismatches.
// Mechanism preserved verbatim from the former root mount (src/app/page.tsx).
const NexoraApp = dynamic(
  () => import("@/components/nexora/app-shell").then((m) => m.NexoraApp),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6FA] dark:bg-[#0c1422]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-11 w-11 rounded-lg bg-[#386BFF] animate-pulse" />
          <p className="text-[12px] text-[#64748B] tracking-[0.22em] font-medium">NEXORA</p>
        </div>
      </div>
    ),
  }
);

export function AppClient() {
  return <NexoraApp />;
}
