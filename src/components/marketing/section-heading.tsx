import { cn } from "cn";

import { Reveal } from "./reveal";

interface SectionHeadingProps {
  /** Small mono uppercase eyebrow, e.g. "HOW IT WORKS". */
  eyebrow: string;
  title: string;
  description?: string;
  align?: "start" | "center";
  className?: string;
}

/**
 * Consistent section header: mono eyebrow + tight-tracked display title +
 * muted lead paragraph. Vertical rhythm is owned by the section wrapper
 * (py-20 md:py-28), not by this component.
 */
export function SectionHeading({
  eyebrow,
  title,
  description,
  align = "start",
  className,
}: SectionHeadingProps) {
  const centered = align === "center";

  return (
    <Reveal
      className={cn(
        "flex max-w-2xl flex-col gap-4",
        centered && "mx-auto items-center text-center",
        className
      )}
    >
      <p className="font-mono text-xs font-medium tracking-[0.22em] text-muted-foreground uppercase">
        {eyebrow}
      </p>
      <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl md:text-[2.75rem] md:leading-[1.15]">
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
