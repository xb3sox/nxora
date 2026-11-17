import { cn } from "cn";

/**
 * NEXORA brand mark: three connected nodes forming an ascending path —
 * the conversation-to-deal pipeline, drawn as one geometric glyph.
 * Pure inline SVG, aria-hidden; the wordmark carries the accessible name.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn("size-7", className)}
    >
      <rect
        x="1.25"
        y="1.25"
        width="29.5"
        height="29.5"
        rx="8"
        className="fill-foreground"
      />
      <path
        d="M9.5 22.5V9.5L22.5 22.5V9.5"
        stroke="var(--primary-foreground, oklch(0.985 0.001 106.423))"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <circle cx="9.5" cy="9.5" r="2.2" className="fill-background" />
      <circle cx="22.5" cy="22.5" r="2.2" className="fill-background" />
      <circle cx="22.5" cy="9.5" r="2.2" className="fill-background" />
      <circle cx="16" cy="16" r="1.6" className="fill-emerald-600" />
    </svg>
  );
}

interface LogoProps {
  className?: string;
  wordmarkClassName?: string;
}

export function Logo({ className, wordmarkClassName }: LogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span
        className={cn(
          "text-sm font-semibold tracking-[0.28em] text-foreground",
          wordmarkClassName
        )}
      >
        NEXORA
      </span>
    </span>
  );
}
