export function Logo({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="wr-flame" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#F06A1F" /><stop offset="1" stopColor="#FF8A3D" />
        </linearGradient>
      </defs>
      <path d="M12 30 L32 13 L52 30 V52 H12 Z" fill="none" stroke="#9CC9FF" strokeWidth="4" strokeLinejoin="round" />
      <path d="M32 47c-6 0-9-4-9-8.5 0-5 4.5-7.5 5.5-12 2.5 2 3 4.5 2.8 6.5 1.7-1 3-3 3.2-5.5 3.7 3 6.5 6.5 6.5 11 0 4.5-3 8.5-9 8.5z" fill="url(#wr-flame)" />
    </svg>
  );
}
