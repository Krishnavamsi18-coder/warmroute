import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ZoomIn, ZoomOut, Maximize2, Share2, Download } from 'lucide-react';
import { fmtDate, fmtNum } from '../../lib/format';
import { Empty, Sheet } from '../../components/ui';

export interface Star { id: string; zone: string; lat: number; lng: number; date: string; temp?: number | null; kind: string; points: number; summaryEn?: string; summaryHi?: string; placeName: string; gratitude?: string | null }
export interface Sky { stars: Star[]; constellations: { zone: string; nameEn: string; nameHi: string; count: number }[]; points: number; tier: string; badges: string[]; trustScore: number; verified: number; streak: number }

const W = 1000;
const H = 640;
const jitter = (id: string, k: number) => ((id.charCodeAt(k % id.length) * 37 + k * 11) % 40) - 20;

/** The constellation map: pan by dragging, zoom with buttons, wheel or pinch; tap a star; share as an image. */
export function SkyMap({ sky }: { sky: Sky }) {
  const { t, i18n } = useTranslation();
  const hi = i18n.language === 'hi';
  const [sel, setSel] = useState<Star | null>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  const placed = useMemo(() => {
    const stars = sky.stars;
    if (!stars.length) return [];
    const lats = stars.map((s) => s.lat), lngs = stars.map((s) => s.lng);
    const pad = 0.025;
    let minLat = Math.min(...lats) - pad, maxLat = Math.max(...lats) + pad, minLng = Math.min(...lngs) - pad, maxLng = Math.max(...lngs) + pad;
    const span = Math.max(maxLat - minLat, (maxLng - minLng) * (H / W), 0.08);
    const cLat = (minLat + maxLat) / 2, cLng = (minLng + maxLng) / 2;
    minLat = cLat - span / 2; maxLat = cLat + span / 2;
    minLng = cLng - (span * W) / H / 2; maxLng = cLng + (span * W) / H / 2;
    return stars.map((s, i) => ({ ...s, x: ((s.lng - minLng) / (maxLng - minLng)) * W + jitter(s.id, i), y: (1 - (s.lat - minLat) / (maxLat - minLat)) * H + jitter(s.id, i + 3) }));
  }, [sky]);
  const lines = useMemo(() => {
    const byZone = new Map<string, typeof placed>();
    placed.forEach((s) => byZone.set(s.zone, [...(byZone.get(s.zone) ?? []), s]));
    return [...byZone.values()].flatMap((list) => list.slice(1).map((s, i) => [list[i], s] as const));
  }, [placed]);

  const zoom = (factor: number, cx = W / 2, cy = H / 2) => setView((v) => {
    const k = Math.max(1, Math.min(5, v.k * factor));
    const x = cx - ((cx - v.x) * k) / v.k, y = cy - ((cy - v.y) * k) / v.k;
    return clamp({ x, y, k });
  });
  const clamp = (v: { x: number; y: number; k: number }) => ({ k: v.k, x: Math.min(0, Math.max(W - W * v.k, v.x)), y: Math.min(0, Math.max(H - H * v.k, v.y)) });
  const toSvg = (clientX: number, clientY: number) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * W, y: ((clientY - r.top) / r.height) * H };
  };

  const share = async () => {
    setBusy(true);
    try {
      const c = document.createElement('canvas');
      c.width = 1080; c.height = 1350;
      const ctx = c.getContext('2d')!;
      const g = ctx.createRadialGradient(540, 300, 50, 540, 600, 1000);
      g.addColorStop(0, '#1A2B4A'); g.addColorStop(1, '#070B18');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1350);
      ctx.strokeStyle = 'rgba(255,167,102,0.35)'; ctx.lineWidth = 2;
      lines.forEach(([a, b]) => { ctx.beginPath(); ctx.moveTo(90 + (a.x / W) * 900, 260 + (a.y / H) * 700); ctx.lineTo(90 + (b.x / W) * 900, 260 + (b.y / H) * 700); ctx.stroke(); });
      placed.forEach((s) => {
        const x = 90 + (s.x / W) * 900, y = 260 + (s.y / H) * 700;
        const rg = ctx.createRadialGradient(x, y, 0, x, y, 22);
        rg.addColorStop(0, 'rgba(255,217,184,1)'); rg.addColorStop(1, 'rgba(255,138,61,0)');
        ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.fill();
      });
      ctx.fillStyle = '#FF8A3D'; ctx.font = '600 44px "Bricolage Grotesque Variable", "Tiro Devanagari Hindi", sans-serif';
      ctx.fillText(t('sky.shareTitle'), 90, 140);
      ctx.fillStyle = '#F4F6FB'; ctx.font = '600 64px "Bricolage Grotesque Variable", "Tiro Devanagari Hindi", sans-serif';
      ctx.fillText(t('sky.shareStars', { n: sky.stars.length }), 90, 1080);
      ctx.font = '400 34px "Inter Variable", "Noto Sans Devanagari Variable", sans-serif'; ctx.fillStyle = '#9CC9FF';
      ctx.fillText('WarmRoute · Delhi', 90, 1260);
      const url = c.toDataURL('image/png');
      setShareUrl(url);
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], 'warmroute-night-sky.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text: t('sky.shareText') });
    } catch { /* cancelled share: the download link stays */ }
    setBusy(false);
  };

  return (
    <div>
      <div className="relative overflow-hidden rounded-md border border-white/10 bg-[radial-gradient(70%_60%_at_50%_30%,#1A2B4A_0%,#0A1222_60%,#070B18_100%)]">
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="h-auto w-full touch-none select-none" role="img" aria-label={t('sky.aria', { n: sky.stars.length })}
          onWheel={(e) => { const p = toSvg(e.clientX, e.clientY); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, p.x, p.y); }}
          onPointerDown={(e) => { pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false }; }}
          onPointerMove={(e) => {
            if (!pointers.current.has(e.pointerId)) return;
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (pointers.current.size === 2) {
              const [a, b] = [...pointers.current.values()];
              const d = Math.hypot(a.x - b.x, a.y - b.y);
              if (pinch.current) { const c = toSvg((a.x + b.x) / 2, (a.y + b.y) / 2); zoom(d / pinch.current, c.x, c.y); }
              pinch.current = d;
              return;
            }
            const st = drag.current;
            if (!st || view.k === 1) return;
            const r = svg.current!.getBoundingClientRect();
            const dx = ((e.clientX - st.x) / r.width) * W, dy = ((e.clientY - st.y) / r.height) * H;
            if (Math.abs(dx) + Math.abs(dy) > 4) st.moved = true;
            setView((v) => clamp({ ...v, x: st.vx + dx, y: st.vy + dy }));
          }}
          onPointerUp={(e) => { pointers.current.delete(e.pointerId); if (pointers.current.size < 2) pinch.current = null; }}
          onPointerCancel={(e) => { pointers.current.delete(e.pointerId); pinch.current = null; }}>
          {Array.from({ length: 90 }, (_, i) => <circle key={i} cx={(i * 113) % W} cy={(i * 71) % H} r={i % 7 === 0 ? 1.4 : 0.8} fill="rgba(156,201,255,.35)" />)}
          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            {lines.map(([a, b], i) => <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="rgba(255,167,102,.35)" strokeWidth={1.5 / view.k} />)}
            {placed.map((s) => (
              <g key={s.id} role="button" tabIndex={0} aria-label={`${s.placeName}, ${fmtDate(s.date, i18n.language)}`} className="cursor-pointer"
                onClick={() => { if (!drag.current?.moved) setSel(s); }} onKeyDown={(e) => e.key === 'Enter' && setSel(s)}>
                <circle cx={s.x} cy={s.y} r={22 / view.k} fill="transparent" />
                <circle className="sky-star" cx={s.x} cy={s.y} r={(5 + Math.min(5, s.points / 8)) / Math.sqrt(view.k)} fill="#FFD9B8" style={{ filter: 'drop-shadow(0 0 8px #FF8A3D)', animationDelay: `${(s.id.charCodeAt(0) % 30) / 10}s` }} />
              </g>
            ))}
            {sky.constellations.map((c) => {
              const first = placed.find((p) => p.zone === c.zone);
              return first ? <text key={c.zone} x={first.x + 14} y={first.y - 14} fill="rgba(244,246,251,.75)" fontSize={18 / view.k}>{hi ? c.nameHi : c.nameEn}</text> : null;
            })}
          </g>
        </svg>
        {sky.stars.length === 0 && <div className="absolute inset-0 grid place-items-center p-6"><Empty title={t('sky.emptyTitle')} body={t('sky.emptyBody')} /></div>}
        {sky.stars.length > 0 && (
          <div className="absolute right-4 top-4 flex flex-col gap-2">
            <button type="button" className="btn-ghost !min-h-12 !w-12 !p-0 !rounded-full" onClick={() => zoom(1.4)} aria-label={t('quest.zoomIn')}><ZoomIn className="h-5 w-5" strokeWidth={1.75} /></button>
            <button type="button" className="btn-ghost !min-h-12 !w-12 !p-0 !rounded-full" onClick={() => zoom(1 / 1.4)} aria-label={t('quest.zoomOut')}><ZoomOut className="h-5 w-5" strokeWidth={1.75} /></button>
            <button type="button" className="btn-ghost !min-h-12 !w-12 !p-0 !rounded-full" onClick={() => setView({ x: 0, y: 0, k: 1 })} aria-label={t('quest.resetView')}><Maximize2 className="h-5 w-5" strokeWidth={1.75} /></button>
          </div>
        )}
      </div>
      {sky.stars.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <button type="button" className="btn-primary" onClick={() => void share()} disabled={busy} aria-busy={busy || undefined}><Share2 className="h-5 w-5" strokeWidth={1.75} aria-hidden />{t('sky.share')}</button>
          {shareUrl && <a className="btn-ghost" href={shareUrl} download="warmroute-night-sky.png"><Download className="h-5 w-5" strokeWidth={1.75} aria-hidden />{t('sky.download')}</a>}
        </div>
      )}
      <Sheet open={!!sel} onClose={() => setSel(null)} title={sel ? sel.placeName : ''}>
        {sel && (
          <div className="space-y-2">
            <p className="text-snow/70">{fmtDate(sel.date, i18n.language)}{sel.temp != null ? ` · ${fmtNum(sel.temp, i18n.language, 1)} °C` : ''}</p>
            <p className="text-lg">{hi ? sel.summaryHi : sel.summaryEn}</p>
            <p className="font-semibold text-ember-400">+{sel.points} {t('sky.points')}</p>
            {sel.gratitude && <blockquote className="border-l-2 border-ember-500 pl-4 font-display text-lg">“{sel.gratitude}”</blockquote>}
            <p className="text-sm text-snow/60">{t('sky.privacy')}</p>
          </div>
        )}
      </Sheet>
    </div>
  );
}
