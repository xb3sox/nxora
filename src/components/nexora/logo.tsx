/**
 * NEXORA mark — two nodes converging into one opportunity node (#24).
 * Colours come from tokens, so the mark inverts with the theme: a dark
 * square with light nodes in light mode, a light square with dark nodes in
 * dark mode (never a white square with white nodes). The opportunity node is
 * the brand accent (emerald-600, the light --beam-accent value) in both.
 *
 * `compact` is the small-size cut (≤ 20px: favicon, footer): thicker lines,
 * larger nodes, so it still reads at 16px. Static files with the same
 * geometry live in public/brand (see docs/DESIGN.md › Logo).
 */
export function NexoraMark({ className = "h-7 w-7", compact = false }: { className?: string; compact?: boolean }) {
  if (compact) {
    return (
      <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
        <rect width="32" height="32" rx="7" className="fill-primary" />
        <path d="M9 9.5 21 16M9 22.5 21 16" className="stroke-primary-foreground" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M21 16H27" className="stroke-primary-foreground" strokeOpacity="0.6" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="9" cy="9.5" r="3.4" className="fill-primary-foreground" />
        <circle cx="9" cy="22.5" r="3.4" className="fill-primary-foreground" />
        <circle cx="21" cy="16" r="4.6" className="fill-emerald-600" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="7" className="fill-primary" />
      <path d="M11 11.2 18.8 15M11 20.8 18.8 17" className="stroke-primary-foreground" strokeOpacity="0.85" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M24.6 16H29" className="stroke-primary-foreground" strokeOpacity="0.6" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="9" cy="10" r="2.6" className="fill-primary-foreground" />
      <circle cx="9" cy="22" r="2.6" className="fill-primary-foreground" />
      <circle cx="21.5" cy="16" r="3.4" className="fill-emerald-600" />
    </svg>
  );
}
