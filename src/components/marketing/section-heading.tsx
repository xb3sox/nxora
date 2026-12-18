"use client";

import { cn } from "cn";

import { useLang } from "./lang";
import { Reveal } from "./reveal";

interface SectionHeadingProps {
  /** id for the visible h2 — sections point aria-labelledby at it. */
  id?: string;
  /** Optional small label above the title (used sparingly). */
  eyebrow?: string;
  title: string;
  description?: string;
  align?: "start" | "center";
  className?: string;
}

/** Calm bilingual section header: optional eyebrow, title, one sentence. */
export function SectionHeading({
  id,
  eyebrow,
  title,
  description,
  align = "start",
  className,
}: SectionHeadingProps) {
  const { isAr } = useLang();
  const centered = align === "center";

  return (
    <Reveal className={cn("flex max-w-2xl flex-col gap-3", centered && "mx-auto items-center text-center", className)}>
      {eyebrow ? (
        <p
          className={cn(
            "text-muted-foreground",
            isAr ? "font-arabic text-sm font-semibold" : "font-mono text-xs font-medium uppercase tracking-[0.18em]"
          )}
        >
          {eyebrow}
        </p>
      ) : null}
      <h2
        id={id}
        className={cn(
          "text-balance font-semibold text-foreground",
          isAr
            ? "font-arabic text-3xl leading-[1.3] sm:text-4xl"
            : "text-3xl leading-[1.15] tracking-tight sm:text-4xl"
        )}
      >
        {title}
      </h2>
      {description ? (
        <p className={cn("text-base leading-relaxed text-muted-foreground", isAr && "font-arabic")}>
          {description}
        </p>
      ) : null}
    </Reveal>
  );
}
