import type { ReactNode } from 'react';

type Tone = 'neutral' | 'ember' | 'frost' | 'jade' | 'danger';
const TONE: Record<Tone, string> = {
  neutral: 'bg-white/8 text-snow/80 border-white/12',
  ember: 'bg-ember-500/12 text-ember-400 border-ember-500/30',
  frost: 'bg-frost-400/10 text-frost-300 border-frost-400/30',
  jade: 'bg-jade-500/12 text-jade-500 border-jade-500/30',
  danger: 'bg-danger-500/12 text-danger-500 border-danger-500/30',
};

export function Badge({ tone = 'neutral', icon, children, className = '' }: { tone?: Tone; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-sm font-medium leading-none ${TONE[tone]} ${className}`}>
      {icon}
      {children}
    </span>
  );
}
