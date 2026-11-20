"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"
import { useNexora } from "@/lib/store"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  // RTL mirror: toasts hug the inline-end corner (bottom-right in English,
  // bottom-left in Arabic) and read in the UI direction. The language store
  // is the source of truth — same pattern as ui/dialog.tsx's close label —
  // so the topbar toggle re-positions live toasts too. The toaster only
  // renders DOM once a toast fires (always post-mount), so there is no
  // hydration surface to mismatch.
  const lang = useNexora((s) => s.lang)
  const rtl = lang === "ar"

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      dir={rtl ? "rtl" : "ltr"}
      position={rtl ? "bottom-left" : "bottom-right"}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4" />
        ),
        info: (
          <InfoIcon className="size-4" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4" />
        ),
        error: (
          <OctagonXIcon className="size-4" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
