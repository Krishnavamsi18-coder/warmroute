import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion } from 'framer-motion';
import { client, call } from '../../lib/api';
import { fmtDate, fmtNum } from '../../lib/format';
import { Empty, PageTitle, Sheet, Spinner } from '../../components/ui';
import { GoalBar } from '../onboarding/Home';

interface Star { id: string; zone: string; lat: number; lng: number; date: string; temp?: number | null; kind: string; points: number; summaryEn?: string; summaryHi?: string; placeName: string; gratitude?: string | null }
interface Sky { stars: Star[]; constellations: { zone: string; nameEn: string; nameHi: string; count: number }[]; points: number; tier: string; badges: string[]; trustScore: number; verified: number; streak: number }
interface League { rows: { mohalla: string; warmthIndex: number; helps: number; blankets: number; activeUsers: number }[]; goals: { area: string; target: number; done: number; titleEn: string; titleHi: string }[] }

const W = 1000;
const H = 760;
const jitter = (id: string, k: number) => ((id.charCodeAt(k % id.length) * 37 + k * 11) % 40) - 20;

export function NightSky() {
  const { t, i18n } = useTranslation();
  const reduce = useReducedMotion();
  const hi = i18n.language === 'hi';
  const [sky, setSky] = useState<Sky | null>(null);
  const [league, setLeague] = useState<League | null>(null);
  const [sel, setSel] = useState<Star | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    call<Sky>(client.queries.nightSky()).then(setSky).catch(() => setSky({ stars: [], constellations: [], points: 0, tier: 'normal', badges: [], trustScore: 60, verified: 0, streak: 0 }));
    call<League>(client.queries.leagues()).then(setLeague).catch(() => null);
  }, []);

  // Fit the sky to where the user's stars are (padded), so a few neighbourhoods fill the frame like a constellation.
  const placed = useMemo(() => {
    const stars = sky?.stars ?? [];
    if (!stars.length) return [];
    const lats = stars.map((s) => s.lat), lngs = stars.map((s) => s.lng);
    const pad = 0.025;
    let minLat = Math.min(...lats) - pad, maxLat = Math.max(...lats) + pad, minLng = Math.min(...lngs) - pad, maxLng = Math.max(...lngs) + pad;
    const span = Math.max(maxLat - minLat, (maxLng - minLng) * (H / W), 0.08);
    const cLat = (minLat + maxLat) / 2, cLng = (minLng + maxLng) / 2;
    minLat = cLat - span / 2; maxLat = cLat + span / 2;
    minLng = cLng - (span * W) / H / 2; maxLng = cLng + (span * W) / H / 2;
    return stars.map((s, i) => ({
      ...s,
      x: ((s.lng - minLng) / (maxLng - minLng)) * W + jitter(s.id, i),
      y: (1 - (s.lat - minLat) / (maxLat - minLat)) * H + jitter(s.id, i + 3),
    }));
  }, [sky]);
  const lines = useMemo(() => {
    const byZone = new Map<string, typeof placed>();
    placed.forEach((s) => byZone.set(s.zone, [...(byZone.get(s.zone) ?? []), s]));
    return [...byZone.values()].flatMap((list) => list.slice(1).map((s, i) => [list[i], s] as const));
  }, [placed]);

  const share = async () => {
    const c = canvas.current;
    if (!c || !sky) return;
    const ctx = c.getContext('2d')!;
    c.width = 1080; c.height = 1350;
    const g = ctx.createRadialGradient(540, 300, 50, 540, 600, 1000);
    g.addColorStop(0, '#1e3a5f'); g.addColorStop(1, '#070D1A');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1350);
    placed.forEach((s) => {
      const x = 90 + (s.x / W) * 900; const y = 260 + (s.y / H) * 700;
      const rg = ctx.createRadialGradient(x, y, 0, x, y, 22);
      rg.addColorStop(0, 'rgba(253,230,138,1)'); rg.addColorStop(1, 'rgba(253,230,138,0)');
      ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = '#F59E0B'; ctx.font = '700 44px "Noto Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillText(t('sky.shareTitle'), 90, 140);
    ctx.fillStyle = '#F5EFE6'; ctx.font = '600 64px "Noto Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillText(t('sky.shareStars', { n: sky.stars.length }), 90, 1080);
    ctx.font = '500 38px "Noto Serif", "Noto Serif Devanagari", serif'; ctx.fillStyle = '#FDE68A';
    ctx.fillText(t('app.tagline'), 90, 1160);
    ctx.font = '500 30px "Noto Sans", sans-serif'; ctx.fillStyle = '#93C5FD';
    ctx.fillText('WarmRoute · Delhi', 90, 1260);
    const url = c.toDataURL('image/png');
    setShareUrl(url);
    try {
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], 'warmroute-night-sky.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text: t('sky.shareText') });
    } catch { /* user cancelled share; the download link stays visible */ }
  };

  if (!sky) return <div className="p-8 grid place-items-center"><Spinner /></div>;
  return (
    <main className="mx-auto max-w-5xl px-4 py-6 space-y-6">
      <PageTitle title={t('sky.title')} sub={t('sky.sub')} />
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-[14px] bg-night-800/70 px-4 py-3"><div className="text-2xl font-extrabold text-ember-400 tabular-nums">{fmtNum(sky.points, i18n.language)}</div><div className="text-sm text-paper/70">{t('sky.points')}</div></div>
        <div className="rounded-[14px] bg-night-800/70 px-4 py-3"><div className="text-2xl font-extrabold tabular-nums">{fmtNum(sky.stars.length, i18n.language)}</div><div className="text-sm text-paper/70">{t('sky.stars')}</div></div>
        <div className="rounded-[14px] bg-night-800/70 px-4 py-3"><div className="text-2xl font-extrabold tabular-nums">{fmtNum(sky.constellations.length, i18n.language)}</div><div className="text-sm text-paper/70">{t('sky.constellations')}</div></div>
      </div>

      <div className="relative overflow-hidden rounded-[24px] border border-white/10 bg-[radial-gradient(70%_60%_at_50%_30%,#1e3a5f_0%,#0A1222_60%,#070D1A_100%)]">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={t('sky.aria', { n: sky.stars.length })}>
          {Array.from({ length: 90 }, (_, i) => <circle key={i} cx={(i * 113) % W} cy={(i * 71) % H} r={i % 7 === 0 ? 1.4 : 0.8} fill="rgba(147,197,253,.35)" />)}
          {lines.map(([a, b], i) => <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="rgba(253,230,138,.35)" strokeWidth="1.5" />)}
          {placed.map((s, i) => (
            <g key={s.id} role="button" tabIndex={0} aria-label={`${s.placeName}, ${fmtDate(s.date, i18n.language)}`} onClick={() => setSel(s)} onKeyDown={(e) => e.key === 'Enter' && setSel(s)} className="cursor-pointer">
              <circle cx={s.x} cy={s.y} r="22" fill="transparent" />
              <motion.circle cx={s.x} cy={s.y} r={5 + Math.min(5, s.points / 8)} fill="#FDE68A"
                initial={reduce ? false : { opacity: 0, scale: 0 }} animate={reduce ? undefined : { opacity: [0.6, 1, 0.6], scale: 1 }}
                transition={{ delay: i * 0.04, opacity: { repeat: Infinity, duration: 3 + (i % 4) } }} style={{ filter: 'drop-shadow(0 0 8px #F59E0B)' }} />
            </g>
          ))}
          {sky.constellations.map((c) => {
            const first = placed.find((p) => p.zone === c.zone);
            return first ? <text key={c.zone} x={first.x + 14} y={first.y - 14} fill="rgba(245,239,230,.75)" fontSize="18">{hi ? c.nameHi : c.nameEn}</text> : null;
          })}
        </svg>
        {sky.stars.length === 0 && <div className="absolute inset-0 grid place-items-center p-6"><Empty title={t('sky.emptyTitle')} body={t('sky.emptyBody')} /></div>}
      </div>
      {sky.stars.length > 0 && (
        <div className="flex flex-wrap gap-3 items-center">
          <button className="btn-primary" onClick={() => void share()}>{t('sky.share')}</button>
          {shareUrl && <a className="btn-ghost" href={shareUrl} download="warmroute-night-sky.png">{t('sky.download')}</a>}
        </div>
      )}
      <canvas ref={canvas} className="hidden" aria-hidden />

      {league && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold">{t('sky.leagueTitle')}</h2>
          <p className="text-paper/70">{t('sky.leagueSub')}</p>
          <div className="grid gap-4 sm:grid-cols-3">{league.goals.map((g) => <div key={g.area} className="rounded-[16px] bg-night-800/60 p-4"><GoalBar goal={g} /></div>)}</div>
          <ol className="divide-y divide-white/8 rounded-[16px] border border-white/10">
            {league.rows.slice(0, 10).map((r, i) => (
              <li key={r.mohalla} className="flex items-center gap-4 px-4 min-h-14">
                <span className="w-6 text-paper/60 tabular-nums">{i + 1}</span>
                <span className="flex-1 font-semibold">{r.mohalla}</span>
                <span className="text-sm text-paper/60">{t('sky.helps', { n: r.helps })}</span>
                <span className="text-lg font-extrabold text-ember-400 tabular-nums">{fmtNum(r.warmthIndex, i18n.language, 2)}</span>
              </li>
            ))}
            {league.rows.length === 0 && <li className="p-4 text-paper/60">{t('sky.leagueEmpty')}</li>}
          </ol>
          <p className="text-xs text-paper/50">{t('sky.leagueHow')}</p>
        </section>
      )}

      <Sheet open={!!sel} onClose={() => setSel(null)} title={sel ? sel.placeName : ''}>
        {sel && (
          <div className="space-y-2">
            <p className="text-paper/70">{fmtDate(sel.date, i18n.language)}{sel.temp != null ? ` · ${fmtNum(sel.temp, i18n.language, 1)} °C` : ''}</p>
            <p className="text-lg">{hi ? sel.summaryHi : sel.summaryEn}</p>
            <p className="text-ember-400 font-semibold">+{sel.points} {t('sky.points')}</p>
            {sel.gratitude && <blockquote className="font-quote text-lg border-l-2 border-ember-500 pl-3">“{sel.gratitude}”</blockquote>}
            <p className="text-xs text-paper/50">{t('sky.privacy')}</p>
          </div>
        )}
      </Sheet>
    </main>
  );
}
