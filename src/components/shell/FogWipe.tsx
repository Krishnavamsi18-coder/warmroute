import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

/** 400 ms fog sweep between routes (not on first load, not with reduced motion). */
export function FogWipe() {
  const { pathname } = useLocation();
  const [key, setKey] = useState(0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setKey((k) => k + 1);
    window.scrollTo({ top: 0 });
  }, [pathname]);
  if (!key) return null;
  return <div key={key} className="fog-wipe pointer-events-none fixed inset-0 z-[45]" aria-hidden />;
}
