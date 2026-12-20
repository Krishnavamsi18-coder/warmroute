import { useEffect, useRef } from 'react';

/** Winter fog and cold motes on one canvas: ≤120 particles, paused off-screen, still with reduced motion. */
export function StoryMist() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0, h = 0, raf = 0, visible = false;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const motes = Array.from({ length: 110 }, (_, i) => ({ x: (i * 97) % 1000 / 1000, y: (i * 61) % 1000 / 1000, r: 0.6 + (i % 5) * 0.35, v: 0.00012 + (i % 7) * 0.00004, d: (i % 3) - 1 }));
    const fog = Array.from({ length: 6 }, (_, i) => ({ x: i / 6, y: 0.55 + (i % 3) * 0.12, r: 0.28 + (i % 2) * 0.1, v: 0.00003 + i * 0.000008 }));
    const resize = () => {
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const draw = (dt: number) => {
      ctx.clearRect(0, 0, w, h);
      for (const f of fog) {
        f.x = (f.x + f.v * dt) % 1.4;
        const cx = (f.x - 0.2) * w, cy = f.y * h, r = f.r * Math.max(w, h);
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, 'rgba(156,180,210,0.10)'); g.addColorStop(1, 'rgba(156,180,210,0)');
        ctx.fillStyle = g; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      ctx.fillStyle = 'rgba(227,240,255,0.55)';
      for (const m of motes) {
        m.y = (m.y + m.v * dt) % 1; m.x = (m.x + m.d * m.v * 0.3 * dt + 1) % 1;
        ctx.beginPath(); ctx.arc(m.x * w, m.y * h, m.r, 0, Math.PI * 2); ctx.fill();
      }
    };
    let last = performance.now();
    const loop = (now: number) => { draw(Math.min(48, now - last)); last = now; if (visible) raf = requestAnimationFrame(loop); };
    resize();
    draw(0);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting && !reduce;
      cancelAnimationFrame(raf);
      if (visible) { last = performance.now(); raf = requestAnimationFrame(loop); }
    });
    io.observe(canvas);
    window.addEventListener('resize', resize);
    return () => { io.disconnect(); cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
  }, []);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />;
}
