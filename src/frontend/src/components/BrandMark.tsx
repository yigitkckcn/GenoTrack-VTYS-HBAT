export function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-[var(--accent)]"
    >
      <path
        d="M224 24H72C45.49 24 24 45.49 24 72V184C24 210.51 45.49 232 72 232H184C210.51 232 232 210.51 232 184V116H136V148H200V184C200 192.84 192.84 200 184 200H72C63.16 200 56 192.84 56 184V72C56 63.16 63.16 56 72 56H224V24Z"
        fill="currentColor"
      />
      <rect x="88" y="116" width="32" height="32" rx="6" fill="currentColor" />
    </svg>
  );
}

export function BrandLockup() {
  return (
    <span className="inline-flex items-center gap-2.5 text-[17px] font-medium tracking-[-0.01em] text-ink-primary">
      <BrandMark size={24} />
      <span>GenoTrack</span>
    </span>
  );
}
