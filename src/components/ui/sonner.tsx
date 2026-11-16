"use client"

import { useEffect, useState } from "react"
import { useTheme } from "next-themes"
import { Toaster as Sonner, ToasterProps } from "sonner"

/**
 * App-wide Sonner toaster. Reads the resolved theme from next-themes and the
 * document direction (html[dir]) so toasts flip correctly in Arabic RTL.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()
  const [dir, setDir] = useState<"ltr" | "rtl">("ltr")

  useEffect(() => {
    const el = document.documentElement
    const sync = () => setDir(el.dir === "rtl" ? "rtl" : "ltr")
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(el, { attributes: true, attributeFilter: ["dir"] })
    return () => observer.disconnect()
  }, [])

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      dir={dir}
      position={dir === "rtl" ? "bottom-left" : "bottom-right"}
      className="toaster group"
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
          success: "[--success-bg:var(--accent)] [--success-text:var(--accent-foreground)]",
          error: "[--error-bg:var(--destructive)] [--error-text:white]",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
