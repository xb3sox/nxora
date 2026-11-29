"use client";

import * as React from "react";
import { create } from "zustand";
import { useNexora } from "@/lib/store";
import { NAV_FLAT } from "./nav";

/* =====================================================================
   App-wide keyboard shortcuts (U1)
   - j / k         roving selection over the active view's primary items
   - /             open the global search (the Cmd/Ctrl-K palette)
   - g then 1-9     jump to a view, in left-nav order (NAV_FLAT)
   - ?             open the bilingual shortcut sheet (shortcuts-sheet.tsx)

   Design notes:
   - j/k move REAL focus onto the selected item (roving focus, not a fake
     highlight), so Enter activation is the platform's own — there is no
     click synthesis anywhere and no double-activation edge cases. The
     selected item additionally carries data-shortcut-selected, which
     globals.css paints with the emerald accent ring (the app's focus-ring
     geometry, never indigo/blue).
   - Key matching is PHYSICAL (e.key first, e.code as the layout-proof
     fallback): an Arabic OS layout still fires on the j/k/g/digit/slash
     key positions. Latin kbd chips in the sheet are LTR islands.
   - Every shortcut stands down while typing (input / textarea /
     contenteditable / select) and while any Radix overlay is open
     (dialog / menu / listbox portal) — Escape stays native so every
     dialog, sheet and menu keeps closing, and the command palette keeps
     its own arrow handling.
   ===================================================================== */

const SELECTED_ATTR = "data-shortcut-selected";
const ITEM_ATTR = "data-shortcut-item";
/** How long `g` stays armed waiting for its view digit. */
const G_PENDING_MS = 1_000;

/** Tiny UI store: open state for the reference sheet. */
interface ShortcutsState {
  helpOpen: boolean;
  setHelpOpen: (open: boolean) => void;
}
export const useShortcutsStore = create<ShortcutsState>()((set) => ({
  helpOpen: false,
  setHelpOpen: (helpOpen) => set({ helpOpen }),
}));

/** True while the event targets a text-entry surface. ALL shortcuts are
 *  suspended there — typing "g" in the AI composer or a search field is
 *  just the letter g. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

/** True while any Radix overlay layer is open (portal contents carry
 *  data-state="open"): dialogs, sheets, dropdown menus, selects, popovers
 *  and the Mission Control panel. Their internal key handling (palette
 *  arrows, dialog Escape) is left untouched. */
function hasOpenOverlay(): boolean {
  return !!document.querySelector(
    '[role="dialog"][data-state="open"], [role="menu"][data-state="open"], [role="listbox"][data-state="open"]'
  );
}

/** The active view's primary items, in DOM (= visual) order. Views opt rows
 *  and cards in with data-shortcut-item; views without a primary list
 *  (AI chat, Settings, Channels config) simply return none — j/k no-op. */
function shortcutItems(): HTMLElement[] {
  const main = document.querySelector("main");
  if (!main) return [];
  return Array.from(main.querySelectorAll<HTMLElement>(`[${ITEM_ATTR}]`));
}

function clearSelection(): void {
  document
    .querySelectorAll(`[${SELECTED_ATTR}]`)
    .forEach((el) => el.removeAttribute(SELECTED_ATTR));
}

/** Move the roving selection by one item. CLAMPED (no wrap) at both ends;
 *  with nothing selected yet, j starts at the top and k at the bottom.
 *  Returns true when the view has a navigable list (the key was consumed). */
function moveSelection(dir: 1 | -1): boolean {
  const items = shortcutItems();
  if (items.length === 0) return false;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const current = active ? items.indexOf(active) : -1;
  const next =
    current === -1
      ? dir === 1 ? 0 : items.length - 1
      : Math.min(items.length - 1, Math.max(0, current + dir));
  const el = items[next];
  if (!el || el === active) return true;
  clearSelection();
  el.setAttribute(SELECTED_ATTR, "true");
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "nearest", inline: "nearest" });
  return true;
}

/** Mount once in the signed-in shell (shortcuts never run on the sign-in
 *  gate or the marketing site). */
export function useAppShortcuts(): void {
  const setCmdk = useNexora((s) => s.setCmdk);
  const setView = useNexora((s) => s.setView);
  const setHelpOpen = useShortcutsStore((s) => s.setHelpOpen);
  const view = useNexora((s) => s.view);

  // A view switch always starts the roving selection from scratch.
  React.useEffect(() => {
    clearSelection();
  }, [view]);

  React.useEffect(() => {
    let gPending = false;
    let gTimer = 0;
    const armG = () => {
      gPending = true;
      window.clearTimeout(gTimer);
      gTimer = window.setTimeout(() => { gPending = false; }, G_PENDING_MS);
    };
    const disarmG = () => {
      gPending = false;
      window.clearTimeout(gTimer);
    };

    const onKey = (e: KeyboardEvent) => {
      // IME composition and modifier combos (Cmd/Ctrl/Alt) are never ours.
      if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      if (hasOpenOverlay()) return;

      const key = e.key;
      const code = e.code;

      // ? — the reference sheet (Shift+/ on QWERTY, direct on other layouts).
      if (key === "?" || (code === "Slash" && e.shiftKey)) {
        e.preventDefault();
        disarmG();
        setHelpOpen(true);
        return;
      }
      // / — global search. preventDefault keeps Firefox quick-find away.
      if (key === "/" || code === "Slash") {
        e.preventDefault();
        disarmG();
        setCmdk(true);
        return;
      }
      // g — arm the one-second view-jump sequence.
      if (key === "g" || code === "KeyG") {
        disarmG();
        armG();
        return;
      }
      // 1-9 (main row or numpad) — while g is armed, jump to that view in
      // left-nav order. Bare digits are left to the page.
      const digitMatch = /^(?:Digit|Numpad)([1-9])$/.exec(code);
      const digit = digitMatch ? Number(digitMatch[1]) : /^[1-9]$/.test(key) ? Number(key) : null;
      if (digit !== null) {
        if (!gPending) return;
        disarmG();
        const target = NAV_FLAT[digit - 1];
        if (target) {
          e.preventDefault();
          setView(target.key);
        }
        return;
      }
      // j / k — roving selection, physical keys.
      if (key === "j" || code === "KeyJ") {
        disarmG();
        if (moveSelection(1)) e.preventDefault();
        return;
      }
      if (key === "k" || code === "KeyK") {
        disarmG();
        if (moveSelection(-1)) e.preventDefault();
        return;
      }
      // Any other key cancels an armed g so it can never fire late.
      if (gPending) disarmG();
    };

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(gTimer);
    };
  }, [setCmdk, setView, setHelpOpen]);
}
