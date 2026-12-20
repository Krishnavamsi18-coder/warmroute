import type { RankId } from '../../../shared/quest';

/** Rank emblems: one 64-grid SVG each, ember on night, no text. */
export function RankEmblem({ rank, className = 'h-16 w-16' }: { rank: RankId; className?: string }) {
  const ring = <circle cx="32" cy="32" r="29" fill="#0F1B33" stroke="#FF8A3D" strokeOpacity="0.5" strokeWidth="2" />;
  const flame = (x: number, y: number, s = 1) => (
    <path transform={`translate(${x} ${y}) scale(${s})`} d="M0 -14c4 5 6 8.5 6 12A6 6 0 0 1 0 4a6 6 0 0 1-6-6c0-3.5 2-7 6-12z" fill="#FF8A3D" />
  );
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      {ring}
      {rank === 'chingari' && (
        <g fill="#FFA766">
          <path d="M32 18 L35 29 L46 32 L35 35 L32 46 L29 35 L18 32 L29 29 Z" />
          <circle cx="44" cy="20" r="2" /><circle cx="20" cy="44" r="1.5" />
        </g>
      )}
      {rank === 'diya' && (
        <g>
          <path d="M16 38c3 6 9 8 16 8s13-2 16-8z" fill="#F06A1F" />
          {flame(32, 34, 1)}
        </g>
      )}
      {rank === 'mashaal' && (
        <g>
          <path d="M28 30 H36 L34 50 H30 Z" fill="#9CC9FF" opacity="0.8" />
          <rect x="26" y="27" width="12" height="5" rx="2" fill="#3A5A7A" />
          {flame(32, 24, 1.1)}
        </g>
      )}
      {rank === 'alaav' && (
        <g>
          <path d="M18 48 L46 40 M18 40 L46 48" stroke="#8B5A2B" strokeWidth="4" strokeLinecap="round" />
          {flame(26, 38, 0.9)}{flame(38, 38, 0.9)}{flame(32, 34, 1.3)}
        </g>
      )}
      {rank === 'suraj' && (
        <g>
          {Array.from({ length: 12 }, (_, i) => <rect key={i} x="31" y="10" width="2" height="7" rx="1" fill="#FFA766" transform={`rotate(${i * 30} 32 32)`} />)}
          <circle cx="32" cy="32" r="11" fill="#FF8A3D" />
        </g>
      )}
    </svg>
  );
}
