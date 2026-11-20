"use client"

/**
 * NEXORA toast API — backed by Sonner (the modern shadcn/ui toast).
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
  variant?: "default" | "destructive"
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
