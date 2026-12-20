import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/** Screens built around a map keep native scrolling, so the wheel always zooms the map. */
const NATIVE = ['/live', '/report', '/officer', '/manager', '/survey'];

let lenis: Lenis | null = null;

/** The running smooth scroller, if any (null on map screens, touch-only use and reduced motion). */
export const getLenis = () => lenis;

/** Pause or resume smooth scrolling, for full-screen overlays like the menu. */
export function lockScroll(locked: boolean) {
  if (!lenis) return;
  if (locked) lenis.stop();
  else lenis.start();
}

/**
 * Slow, weighted wheel scrolling (Lenis), driven by GSAP's ticker so ScrollTrigger scrubs stay in step.
 * Touch keeps the phone's own scrolling. Mounted once in the app shell.
 */
export function useSmoothScroll() {
  const { pathname } = useLocation();
  const native = NATIVE.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  useEffect(() => {
    if (native || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const l = new Lenis({
      lerp: 0.075,
      wheelMultiplier: 0.9,
      smoothWheel: true,
      syncTouch: false,
      allowNestedScroll: true,
      autoRaf: false,
      prevent: (node) => !!node.closest?.('.maplibregl-map, [data-lenis-prevent]'),
    });
    lenis = l;
    l.on('scroll', ScrollTrigger.update);
    const tick = (time: number) => l.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(tick);
      l.destroy();
      if (lenis === l) lenis = null;
    };
  }, [native]);

}
