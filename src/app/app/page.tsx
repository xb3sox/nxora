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

/**
 * Runs before React hydrates: Arabic visitors (persisted choice, or an Arabic
 * browser on a true first visit) get the RTL frame (<html lang/dir>) set
 * before first paint, so a hard load of /app never flashes LTR→RTL. Same
 * pre-paint contract as src/app/page.tsx and lib/store.ts's detectInitialLang.
 */
const langBoot = `try{var l=localStorage.getItem("nexora-lang");if(l==="ar"||(!l&&(navigator.language||"").toLowerCase().indexOf("ar")===0)){document.documentElement.lang="ar";document.documentElement.dir="rtl";}}catch(e){}`;

export default function AppPage() {
  return (
    <>
      <script
        id="nexora-lang-boot"
        dangerouslySetInnerHTML={{ __html: langBoot }}
      />
      <AppClient />
    </>
  );
}
