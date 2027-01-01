interface BrandCrestProps {
  className?: string;
}

export function BrandCrest({ className = 'h-7 w-7' }: BrandCrestProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-lg bg-[#0B1329] shadow-sm ring-1 ring-inset ring-white/10 ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none">
        <path
          d="M12 3.75L4.5 7.75V9.25H19.5V7.75L12 3.75Z"
          fill="#FFFFFF"
        />
        <rect x="6.25" y="10.75" width="2" height="6.25" rx="0.5" fill="#E2E8F0" />
        <rect x="11" y="10.75" width="2" height="6.25" rx="0.5" fill="#E2E8F0" />
        <rect x="15.75" y="10.75" width="2" height="6.25" rx="0.5" fill="#E2E8F0" />
        <rect x="4.5" y="18" width="15" height="2" rx="0.75" fill="#818CF8" />
      </svg>
    </span>
  );
}
