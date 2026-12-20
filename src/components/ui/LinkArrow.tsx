import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

/**
 * Underlined link with an arrow. On hover the label rolls up: two stacked copies,
 * the top slides out and the bottom slides in. Reduced motion: underline colour only.
 */
export function LinkArrow({ to, href, children, onClick, className = '' }: { to?: string; href?: string; children: ReactNode; onClick?: () => void; className?: string }) {
  const inner = (
    <>
      <span className="roll relative inline-block overflow-hidden align-bottom">
        <span className="roll-a block">{children}</span>
        <span className="roll-b absolute inset-0 block text-ember-400" aria-hidden>{children}</span>
      </span>
      <ArrowRight className="h-5 w-5 transition-transform duration-150 group-hover:translate-x-0.5" strokeWidth={1.75} aria-hidden />
    </>
  );
  const cls = `group inline-flex items-center gap-2 font-semibold text-snow underline decoration-white/30 underline-offset-8 hover:decoration-ember-400 ${className}`;
  if (to) return <Link to={to} className={cls} onClick={onClick}>{inner}</Link>;
  if (href) return <a href={href} className={cls} onClick={onClick}>{inner}</a>;
  return <button type="button" className={cls} onClick={onClick}>{inner}</button>;
}
