import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import { client, call, type Schema } from '../../lib/api';
import { useSession } from '../../app/session';
import { MapView, type MapMarker } from '../../components/MapView';
import { Skeleton, Sheet } from '../../components/ui';
import { fmtNum, relMinutes } from '../../lib/format';
import { googleMapsLink } from '../../lib/geo';
import { freeBeds } from '../../../shared/shelter-match';

type Shelter = Schema['Shelter']['type'];
type SortKey = 'free' | 'blankets' | 'updated' | 'name';
const colorFor = (s: Shelter) => (!s.openTonight ? '#64748B' : freeBeds(s) >= 5 ? '#22C55E' : freeBeds(s) >= 1 ? '#F59E0B' : '#EF4444');

function Counter({ value, label, tone }: { value: number | null | undefined; label: string; tone: string }) {
  const { i18n } = useTranslation();
  return (
    <div className="min-w-0">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={value ?? 'x'} initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 10, opacity: 0 }} className={`text-3xl sm:text-4xl font-extrabold tabular-nums ${tone}`}>
          {fmtNum(value ?? null, i18n.language)}
        </motion.div>
      </AnimatePresence>
      <div className="text-sm text-paper/70">{label}</div>
    </div>
  );
}

export function LiveDashboard() {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const [shelters, setShelters] = useState<Shelter[] | null>(null);
  const [stats, setStats] = useState<{ officersOnDuty: number; } | null>(null);
  const [openReports, setOpenReports] = useState<number | null>(null);
  const [sort, setSort] = useState<SortKey>('free');
  const [selected, setSelected] = useState<Shelter | null>(null);
  const [, tick] = useState(0);
  const hi = i18n.language === 'hi';
  const authMode = s.signedIn ? 'userPool' : 'identityPool';

  useEffect(() => {
    if (s.loading) return;
    const sub = client.models.Shelter.observeQuery({ authMode }).subscribe({ next: ({ items }) => {
      setShelters(items);
      try { localStorage.setItem('warmroute.shelters', JSON.stringify({ at: Date.now(), items: items.filter((x) => x.openTonight).map((x) => ({ nameEn: x.nameEn, nameHi: x.nameHi, free: freeBeds(x) })) })); } catch { /* storage full */ }
    }, error: () => setShelters((cur) => cur ?? []) });
    const load = () => {
      call<{ officersOnDuty: number }>(client.queries.publicStats({ authMode })).then(setStats).catch(() => null);
      if (s.groups.includes('ADMIN') || s.groups.includes('AUTHORITY')) call<{ cards: { openReports: number } }>(client.queries.insights({ days: 1 })).then((r) => setOpenReports(r.cards.openReports)).catch(() => null);
    };
    load();
    const iv = setInterval(() => { load(); tick((x) => x + 1); }, 30_000);
    return () => { sub.unsubscribe(); clearInterval(iv); };
  }, [s.loading, authMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const totals = useMemo(() => {
    const list = shelters ?? [];
    return {
      free: list.filter((x) => x.openTonight).reduce((a, x) => a + freeBeds(x), 0),
      blankets: list.reduce((a, x) => a + x.blanketsInStock, 0),
      open: list.filter((x) => x.openTonight).length,
    };
  }, [shelters]);

  const sorted = useMemo(() => {
    const list = [...(shelters ?? [])];
    const by: Record<SortKey, (a: Shelter, b: Shelter) => number> = {
      free: (a, b) => freeBeds(b) - freeBeds(a),
      blankets: (a, b) => b.blanketsInStock - a.blanketsInStock,
      updated: (a, b) => (b.lastUpdatedAt ?? '').localeCompare(a.lastUpdatedAt ?? ''),
      name: (a, b) => (hi ? a.nameHi : a.nameEn).localeCompare(hi ? b.nameHi : b.nameEn),
    };
    return list.sort(by[sort]);
  }, [shelters, sort, hi]);

  const markers: MapMarker[] = (shelters ?? []).map((x) => ({
    id: x.id, lat: x.lat, lng: x.lng, kind: 'dot', size: 14 + Math.min(18, freeBeds(x) / 3), color: colorFor(x),
    label: `${hi ? x.nameHi : x.nameEn}: ${freeBeds(x)} ${t('live.free')}`, onClick: () => setSelected(x),
  }));

  return (
    <main className="mx-auto max-w-6xl px-4 py-5 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.9rem] font-extrabold leading-tight">{t('live.title')}</h1>
          <p className="text-paper/70">{t('live.sub')}</p>
        </div>
        <span className="inline-flex items-center gap-2 text-sm text-ok-500"><span className="h-2 w-2 rounded-full bg-ok-500 animate-pulse" aria-hidden />{t('live.liveBadge')}</span>
      </div>

      <section className="grid grid-cols-2 sm:grid-cols-4 gap-4 rounded-[20px] border border-white/10 bg-night-800/60 p-5" aria-live="polite">
        <Counter value={shelters ? totals.free : null} label={t('live.bedsFree')} tone="text-ok-500" />
        <Counter value={shelters ? totals.blankets : null} label={t('live.blankets')} tone="text-ember-400" />
        <Counter value={stats?.officersOnDuty ?? null} label={t('live.officers')} tone="text-frost-300" />
        {openReports !== null ? <Counter value={openReports} label={t('live.openReports')} tone="text-paper" /> : <Counter value={shelters ? totals.open : null} label={t('live.sheltersOpen')} tone="text-paper" />}
      </section>

      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <div className="relative">
          <MapView className="h-[420px] lg:h-[620px]" ariaLabel={t('live.mapAria')} markers={markers} zoom={10.6} />
          <ul className="absolute left-3 bottom-3 glass px-3 py-2 text-xs space-y-1" aria-label={t('live.legend')}>
            {[['#22C55E', 'legend5'], ['#F59E0B', 'legend1'], ['#EF4444', 'legend0'], ['#64748B', 'legendClosed']].map(([c, k]) => (
              <li key={k} className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: c }} aria-hidden />{t(`live.${k}`)}</li>
            ))}
          </ul>
        </div>

        <section className="space-y-3">
          <div className="flex items-center gap-2 overflow-x-auto" role="group" aria-label={t('live.sortBy')}>
            {(['free', 'blankets', 'updated', 'name'] as SortKey[]).map((k) => (
              <button key={k} aria-pressed={sort === k} onClick={() => setSort(k)} className={`min-h-12 px-4 rounded-full border shrink-0 ${sort === k ? 'border-ember-500 text-ember-400' : 'border-white/15 text-paper/80'}`}>{t(`live.sort.${k}`)}</button>
            ))}
          </div>
          <ul className="space-y-2 lg:max-h-[560px] lg:overflow-y-auto pr-1">
            {!shelters && [0, 1, 2, 3, 4].map((i) => <li key={i}><Skeleton className="h-20" /></li>)}
            {sorted.map((x) => {
              const fb = freeBeds(x);
              const stale = x.lastUpdatedAt && Date.now() - new Date(x.lastUpdatedAt).getTime() > 2 * 3600_000;
              return (
                <li key={x.id}>
                  <motion.button layout className="w-full text-left rounded-[14px] border border-white/8 bg-night-800/60 px-4 py-3 flex items-center gap-3 hover:border-white/20" onClick={() => setSelected(x)}>
                    <span className="h-3 w-3 rounded-full shrink-0" style={{ background: colorFor(x) }} aria-hidden />
                    <span className="flex-1 min-w-0">
                      <span className="block font-semibold truncate">{hi ? x.nameHi : x.nameEn}</span>
                      <span className={`block text-sm ${stale ? 'text-ember-400' : 'text-paper/60'}`}>
                        {x.openTonight ? t(`category.${x.category ?? 'men'}`) : t('live.closed')} · {t('live.updated', { when: relMinutes(x.lastUpdatedAt, i18n.language) })}
                      </span>
                    </span>
                    <span className="text-right shrink-0">
                      <motion.span key={fb} initial={{ scale: 1.25 }} animate={{ scale: 1 }} className={`block text-2xl font-extrabold tabular-nums ${fb === 0 ? 'text-danger-500' : fb < 5 ? 'text-ember-400' : 'text-ok-500'}`}>{fmtNum(fb, i18n.language)}</motion.span>
                      <span className="block text-xs text-paper/60">{t('live.free')} · {fmtNum(x.blanketsInStock, i18n.language)} {t('live.blanketsShort')}</span>
                    </span>
                  </motion.button>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-paper/50">{t('app.simulatedNote')}</p>
        </section>
      </div>

      <Sheet open={!!selected} onClose={() => setSelected(null)} title={selected ? (hi ? selected.nameHi : selected.nameEn) : ''}>
        {selected && (
          <div className="space-y-3">
            <p className="text-paper/75">{selected.area} · {t(`category.${selected.category ?? 'men'}`)} · {selected.ngoName}</p>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-night-900 p-3"><div className="text-2xl font-extrabold text-ok-500">{freeBeds(selected)}</div><div className="text-xs text-paper/60">{t('live.free')}</div></div>
              <div className="rounded-xl bg-night-900 p-3"><div className="text-2xl font-extrabold">{selected.bedsTotal}</div><div className="text-xs text-paper/60">{t('live.total')}</div></div>
              <div className="rounded-xl bg-night-900 p-3"><div className="text-2xl font-extrabold text-ember-400">{selected.blanketsInStock}</div><div className="text-xs text-paper/60">{t('live.blanketsShort')}</div></div>
            </div>
            <ul className="flex flex-wrap gap-2 text-sm">
              {selected.hasHotWater && <li className="rounded-full border border-white/15 px-3 py-1">{t('facility.hotWater')}</li>}
              {selected.hasToilet && <li className="rounded-full border border-white/15 px-3 py-1">{t('facility.toilet')}</li>}
              {selected.womenStaff && <li className="rounded-full border border-white/15 px-3 py-1">{t('facility.womenStaff')}</li>}
              {selected.open24h && <li className="rounded-full border border-white/15 px-3 py-1">{t('facility.open24h')}</li>}
            </ul>
            <p className="text-sm text-paper/70">{t('live.quality', { q: fmtNum(selected.qualityScore, i18n.language, 1), n: selected.feedbackCount ?? 0 })}</p>
            <div className="grid grid-cols-2 gap-2">
              <a className="btn-ghost" href={googleMapsLink(selected.lat, selected.lng)} target="_blank" rel="noreferrer">{t('live.directions')}</a>
              <Link className="btn-ghost" to={`/feedback/${selected.id}`}>{t('live.giveFeedback')}</Link>
            </div>
          </div>
        )}
      </Sheet>
    </main>
  );
}
