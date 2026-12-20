/** Custom icons for things lucide doesn't draw. Same 24-grid, 1.75 stroke, currentColor. */
type P = { className?: string; title?: string };
const base = (className = 'h-6 w-6') => ({ className, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const });

export function BlanketIcon({ className, title }: P) {
  return (
    <svg {...base(className)} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path d="M4 6h13a3 3 0 0 1 3 3v9H7a3 3 0 0 1-3-3z" />
      <path d="M4 6v9M8 6v12M12 6v12M16 6v12" opacity=".55" />
      <path d="M20 13H9a2 2 0 0 0 0 4" />
    </svg>
  );
}

export function DiyaIcon({ className, title, lit = true }: P & { lit?: boolean }) {
  return (
    <svg {...base(className)} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path d="M3 14c2 4 5 5 9 5s7-1 9-5H3z" />
      <path d="M7 14c0-1.2 2.2-2 5-2s5 .8 5 2" opacity=".55" />
      {lit && <path d="M12 3c1.6 2 2.4 3.4 2.4 4.8A2.4 2.4 0 0 1 12 10.2a2.4 2.4 0 0 1-2.4-2.4C9.6 6.4 10.4 5 12 3z" fill="currentColor" stroke="none" />}
    </svg>
  );
}

export function FoldedHandsIcon({ className, title }: P) {
  return (
    <svg {...base(className)} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path d="M12 4v8M12 4c-1 0-2 .8-2.6 2L7 12l-2 3 4 5h3" />
      <path d="M12 4c1 0 2 .8 2.6 2L17 12l2 3-4 5h-3" />
    </svg>
  );
}
