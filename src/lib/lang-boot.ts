/**
 * Pre-paint language boot (shared).
 *
 * Runs before React hydrates on EVERY route: Arabic visitors (persisted
 * choice, or an Arabic browser on a true first visit) get the RTL frame
 * (<html lang/dir>) set before first paint, so a hard load never flashes
 * LTR→RTL.
 *
 * D42 note: this script is rendered ONCE from the root layout. It used to
 * live in both src/app/page.tsx and src/app/app/page.tsx, which made React 19
 * log "Encountered a script tag while rendering React component" (and skip
 * execution) whenever a route was reached via client-side navigation, because
 * the RSC payload re-rendered the <script> on the client. The layout never
 * re-renders on navigation, so the error is gone and the boot always runs.
 *
 * Keep in sync with lib/store.ts detectInitialLang.
 */
export const LANG_BOOT_SCRIPT = `try{var l=localStorage.getItem("nexora-lang");if(l==="ar"||(!l&&(navigator.language||"").toLowerCase().indexOf("ar")===0)){document.documentElement.lang="ar";document.documentElement.dir="rtl";}}catch(e){}`;
