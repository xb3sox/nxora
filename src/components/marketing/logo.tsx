import { cn } from "cn";

import { NexoraMark } from "@/components/nexora/logo";

/**
 * NEXORA brand mark — the SAME mark as the app (#24: one identity on the
 * marketing site and in the product). Aria-hidden; the wordmark carries the
 * accessible name.
 */
export function LogoMark({ className }: { className?: string }) {
  return <NexoraMark className={cn("size-7", className)} />;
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
