import { useEffect, useRef, useState, type ElementType } from 'react';

/**
 * Word-by-word reveal when the text enters the viewport (once). Each word arrives dimmer and
 * settles to full opacity. Screen readers get the plain sentence; reduced motion shows it at once.
 */
export function SplitText({ text, as: Tag = 'span', className = '', stagger = 60, delay = 0 }: { text: string; as?: ElementType; className?: string; stagger?: number; delay?: number }) {
  const ref = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setShown(true); io.disconnect(); } }, { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const words = text.split(/(\s+)/);
  return (
    <Tag ref={ref} className={className} aria-label={text}>
      {words.map((w, i) => /^\s+$/.test(w) ? w : (
        <span key={i} aria-hidden className="split-word inline-block" data-shown={shown || undefined}
          style={{ transitionDelay: `${delay + (i / 2) * stagger}ms` }}>{w}</span>
      ))}
    </Tag>
  );
}
