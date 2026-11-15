/** NEXORA logo — geometric mark: three nodes converging into one opportunity. */
export function NexoraMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="7" className="fill-[#386BFF]" />
      <circle cx="9" cy="10" r="2.6" fill="white" fillOpacity="0.95" />
      <circle cx="9" cy="22" r="2.6" fill="white" fillOpacity="0.95" />
      <circle cx="21.5" cy="16" r="3.2" fill="white" />
      <path d="M11 11.2 18.8 15" stroke="white" strokeOpacity="0.8" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M11 20.8 18.8 17" stroke="white" strokeOpacity="0.8" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M24.6 16H29" stroke="white" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
