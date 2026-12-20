import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Logo } from '../Logo';
import { getLenis } from '../../lib/smoothScroll';

/** Night curtain between routes: it covers the swap, then lifts slowly (not on first load, not with reduced motion). */
export function FogWipe() {
  const { pathname } = useLocation();
  const [key, setKey] = useState(0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const lenis = getLenis();
    if (lenis) lenis.scrollTo(0, { immediate: true }); else window.scrollTo({ top: 0 });
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setKey((k) => k + 1);
  }, [pathname]);
  if (!key) return null;
  return (
    <div key={key} className="fog-wipe pointer-events-none fixed inset-0 z-[55] grid place-items-center" aria-hidden>
      <span className="curtain-mark"><Logo className="h-12 w-12" /></span>
    </div>
  );
}
