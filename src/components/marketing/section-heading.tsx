"use client";

import { cn } from "cn";

import { useLang } from "./lang";
import { Reveal } from "./reveal";

interface SectionHeadingProps {
  eyebrow: string;
  title: string;
  description?: string;
  align?: "start" | "center";
  className?: string;
}

/**
 * Consistent bilingual section header. The mono/uppercase eyebrow is an
 * English-only device — Arabic script breaks under letter-spacing, so the
 * Arabic variant renders as clean semi-bold. `tracking-tight` is likewise
 * dropped for Arabic to preserve natural letterforms.
 */
export function SectionHeading({
  eyebrow,
  title,
  description,
  align = "start",
  className,
}: SectionHeadingProps) {
  const { isAr } = useLang();
  const centered = align === "center";

  return (
    <Reveal
      className={cn(
        "flex max-w-2xl flex-col gap-4",
        centered && "mx-auto items-center text-center",
        className
      )}
    >
      <p
        className={cn(
          "text-muted-foreground",
          isAr
            ? "font-arabic text-sm font-semibold"
            : "font-mono text-xs font-medium uppercase tracking-[0.22em]"
        )}
      >
        {eyebrow}
      </p>
      <h2
        className={cn(
          "text-3xl font-semibold text-balance sm:text-4xl md:text-[2.75rem] md:leading-[1.15]",
          !isAr && "tracking-tight"
        )}
      >
        {title}
      </h2>
      {description ? (
        <p className="text-base leading-relaxed text-muted-foreground sm:text-lg">
          {description}
        </p>
      ) : null}
    </Reveal>
  );
}
