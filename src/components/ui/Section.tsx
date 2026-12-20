import type { ReactNode } from 'react';

/** Page section with one of the two container widths (1200 wide, 720 narrow). */
export function Section({ children, narrow, className = '', id, as: Tag = 'section', labelledBy }: { children: ReactNode; narrow?: boolean; className?: string; id?: string; as?: 'section' | 'div' | 'main'; labelledBy?: string }) {
  return (
    <Tag id={id} aria-labelledby={labelledBy} className={`mx-auto w-full px-4 sm:px-6 ${narrow ? 'max-w-[720px]' : 'max-w-[1200px]'} ${className}`}>
      {children}
    </Tag>
  );
}
