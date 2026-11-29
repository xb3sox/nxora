"use client"

/**
 * NEXORA toast API — backed by Sonner (the modern shadcn/ui toast).
 *
 * THE one toast recipe (U3 — documented in docs/DESIGN.md):
 *  - `title` first: the OUTCOME, short and localized ("Changes saved",
 *    "Chats synced") — never a button/feature label ("Rotate", "Quick Capture").
 *  - `description` (optional): the record/context — name, subject or first
 *    line, already localized via biText/localDigits; server errors arrive
 *    pre-localized through api()'s serverMessage().
 *  - tone mapping: `default` = success (the action completed) · `info` =
 *    factual state the user should know, nothing to celebrate (duplicate
 *    ignored, channel still linking) · `destructive` = failure (error icon,
 *    5s duration — server message in the description, never a raw dump).
 *  - duration 3500ms success/info · 5000ms destructive; placement/dir come
 *    from the Toaster (bottom-right EN, bottom-left AR, mirrored RTL).
 *
 * Kept API-compatible with the previous Radix-based hook so every existing
 * call site (`toast({ title, description, variant: "destructive" })`) works
 * unchanged, while rendering through the richer Sonner system: icons, theme
 * awareness, swipe-to-dismiss, stacked toasts and RTL-safe positioning.
 */
import { toast as sonnerToast } from "sonner"

export interface ToastOptions {
  title?: React.ReactNode
  description?: React.ReactNode
  variant?: "default" | "info" | "destructive"
  /** Sonner action button — rendered inline-end, dismisses on click. */
  action?: { label: string; onClick: () => void }
  duration?: number
}

function toast({ title, description, variant, action, duration }: ToastOptions = {}) {
  const common = { description, duration: duration ?? 3500, action }
  if (variant === "destructive") {
    sonnerToast.error(title ?? "Error", {
      ...common,
      duration: duration ?? 5000,
    })
    return
  }
  if (variant === "info") {
    sonnerToast.info(title ?? "", common)
    return
  }
  sonnerToast.success(title ?? "", common)
}

/** Back-compat alias: some views import the bare `toast` function. */
export { toast }

/** Hook API kept identical to the previous implementation. */
export function useToast() {
  return {
    toast,
    dismiss: (toastId?: string | number) => {
      if (toastId !== undefined) sonnerToast.dismiss(toastId)
      else sonnerToast.dismiss()
    },
    // `toasts` intentionally omitted — Sonner owns rendering/state.
    toasts: [],
  }
}
