import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fmtNum } from '../../lib/format';

/** Counts up to `value` when scrolled into view; later changes animate from the current number. */
export function Counter({ value, duration = 1200, className = '', suffix = '' }: { value: number; duration?: number; className?: string; suffix?: string }) {
  const { i18n } = useTranslation();
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(0);
  const [visible, setVisible] = useState(false);
  const from = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setVisible(true); io.disconnect(); } }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(value); from.current = value; return; }
    const start = performance.now(); const a = from.current; let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(a + (value - a) * eased));
      if (p < 1) raf = requestAnimationFrame(tick); else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, visible, duration]);
  return <span ref={ref} className={`tabular-nums ${className}`}>{fmtNum(shown, i18n.language)}{suffix}</span>;
}
