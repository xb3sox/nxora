"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT, langMeta } from "@/lib/i18n";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { eyebrowClass } from "./shared";
import { NAV_FLAT } from "./nav";
import { useAppShortcuts, useShortcutsStore } from "./use-shortcuts";

/* =====================================================================
   Shortcut reference sheet (U1) — opens with ? anywhere in the signed-in
   app. Fully bilingual (dir flips with the store language; kbd chips stay
   Latin LTR islands, the app's existing kbd recipe: 10px, hairline border,
   muted base). Views section lists the real left-nav order — one source
   of truth (NAV_FLAT), so digits can never drift from the rail.
   ===================================================================== */

/** kbd chip — the DESIGN.md "distinct 10px pattern": hairline border, muted
 *  base, always an LTR island so Latin tokens never reorder under bidi. */
function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd
      dir="ltr"
      className="inline-flex min-w-6 shrink-0 items-center justify-center whitespace-nowrap rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-foreground/80"
    >
      {children}
    </kbd>
  );
}

/** One shortcut row — label at the inline start, key chips at the inline
 *  end; mirrors the app's row anatomy (13px label, one visual cadence). */
function Row({ label, keys, muted }: { label: string; keys: React.ReactNode; muted?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span dir="auto" className={cn("min-w-0 text-[13px]", muted ? "text-muted-foreground" : "text-foreground/90")}>
        {label}
      </span>
      <span className="flex shrink-0 items-center gap-1">{keys}</span>
    </div>
  );
}

function SectionTitle({ children, lang }: { children: React.ReactNode; lang: "en" | "ar" }) {
  return <p className={cn("pt-3 first:pt-0", eyebrowClass(lang), "font-semibold text-muted-foreground")}>{children}</p>;
}

function ShortcutsSheet() {
  const lang = useNexora((s) => s.lang);
  const { helpOpen, setHelpOpen } = useShortcutsStore();
  const t = makeT(lang);
  // Apple platforms show Cmd; everything else Ctrl (same rule as the topbar).
  const isApple =
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad/.test(navigator.userAgent || "");

  return (
    <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
      <DialogContent dir={langMeta[lang].dir} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-[15px]">{t("shortcutsTitle")}</DialogTitle>
          <DialogDescription className="text-[13px]">{t("shortcutsDesc")}</DialogDescription>
        </DialogHeader>

        <div className="nexora-scroll -mx-1 max-h-[65vh] overflow-y-auto px-1">
          <SectionTitle lang={lang}>{t("shortcutsNavSection")}</SectionTitle>
          <Row label={t("scNextItem")} keys={<Kbd>j</Kbd>} />
          <Row label={t("scPrevItem")} keys={<Kbd>k</Kbd>} />
          <Row label={t("scOpenItem")} keys={<Kbd>Enter ↵</Kbd>} />
          <Row label={t("scDialogs")} keys={<Kbd>Esc</Kbd>} />

          <SectionTitle lang={lang}>{t("shortcutsSearchSection")}</SectionTitle>
          <Row label={t("scSearch")} keys={<Kbd>/</Kbd>} />
          <Row label={t("search")} keys={<Kbd>{isApple ? "⌘ K" : "Ctrl K"}</Kbd>} />

          <SectionTitle lang={lang}>{t("shortcutsViewsSection")}</SectionTitle>
          <Row label={t("scViewSwitch")} keys={<><Kbd>g</Kbd><span className="text-[11px] text-muted-foreground">{t("scThen")}</span><Kbd>1–9</Kbd></>} />
          {/* The real left-nav order — rendered from NAV_FLAT so the digit
              map in this sheet is always the truth, not a copy of it. */}
          {NAV_FLAT.map((item, i) => (
            <Row
              key={item.key}
              muted
              label={item.label[lang]}
              keys={<><Kbd>g</Kbd><Kbd>{i + 1}</Kbd></>}
            />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Mounts once in the signed-in shell: owns the keydown layer and the
 *  reference sheet it documents. */
export function AppShortcuts() {
  useAppShortcuts();
  return <ShortcutsSheet />;
}
