/** Boardroom logo mark: an easel board with an ink stroke. Same artwork as public/logo.svg. */
export default function BrandMark({ className = "h-8 w-8", title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <rect width="32" height="32" rx="8" fill="#facc15" />
      <rect x="6" y="6.5" width="20" height="14.5" rx="2.5" stroke="#09090b" strokeWidth="2.2" />
      <path
        d="M10 17c2-.8 2.6-4 4.6-4.6s2 2.6 4 2 2-3.2 2-3.2"
        stroke="#09090b"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M12 21.5 10.2 26M20 21.5l1.8 4.5" stroke="#09090b" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
