"use client";

import { cn } from "cn";

import { useLang } from "./lang";
import { Reveal } from "./reveal";

interface SectionHeadingProps {
  /** id for the visible h2 — sections point aria-labelledby at it. */
  id?: string;
  eyebrow: string;
  title: string;
  description?: string;
  align?: "start" | "center";
  /** Editorial index numeral rendered "01"–"09" in mono/.tnum (optional). */
  index?: number;
  /** Display voice — editorial serif (Fraunces) for signature headings.
   *  Arabic glyphs fall through to IBM Plex Sans Arabic automatically. */
  display?: boolean;
  className?: string;
}

/**
 * Consistent bilingual section header: hairline + eyebrow (+ optional index
 * numeral), display title, description. The mono/uppercase eyebrow and the
 * tight display tracking are English-only devices — Arabic script breaks
 * under letter-spacing, so Arabic renders as clean semibold with more
 * generous leading.
 */
export function SectionHeading({
  id,
  eyebrow,
  title,
  description,
  align = "start",
  index,
  display = false,
  className,
}: SectionHeadingProps) {
  const { isAr } = useLang();
  const centered = align === "center";

  return (
    <Reveal
      className={cn(
        "flex max-w-2xl flex-col gap-5",
        centered && "mx-auto items-center text-center",
        className
      )}
    >
      <div
        className={cn(
          "flex w-full items-center gap-3",
          centered && "justify-center"
        )}
      >
        <span aria-hidden="true" className="hairline w-10 shrink-0" />
        <p
          className={cn(
            "shrink-0 text-muted-foreground",
            isAr
              ? "font-arabic text-sm font-semibold"
              : "font-mono text-xs font-medium uppercase tracking-[0.22em]"
          )}
        >
          {eyebrow}
        </p>
        {centered && <span aria-hidden="true" className="hairline w-10 shrink-0" />}
        {typeof index === "number" && !centered && (
          <span
            aria-hidden="true"
            className="tnum ms-auto font-mono text-xs font-medium text-muted-foreground/70"
          >
            {String(index).padStart(2, "0")}
          </span>
        )}
      </div>
      <h2
        id={id}
        className={cn(
          "font-semibold text-balance",
          isAr
            ? cn(
                "font-arabic md:leading-[1.3]",
                display
                  ? "text-3xl sm:text-4xl md:text-[2.9rem]"
                  : "text-3xl sm:text-4xl md:text-[2.75rem]"
              )
            : display
              ? "font-display text-4xl leading-[1.12] tracking-display sm:text-5xl md:text-[3.4rem] md:leading-[1.08]"
              : "text-3xl leading-[1.2] tracking-display sm:text-4xl md:text-[2.75rem] md:leading-[1.15]"
        )}
      >
        {title}
      </h2>
      {description ? (
        <p
          className={cn(
            "text-base leading-relaxed text-muted-foreground sm:text-lg",
            isAr && "font-arabic"
          )}
        >
          {description}
        </p>
      ) : null}
    </Reveal>
  );
}
