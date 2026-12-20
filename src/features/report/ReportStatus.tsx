import { useEffect, useMemo, useState } from 'react';
import { Footprints, Bike, Car, Truck, type LucideIcon } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { m } from 'framer-motion';
import { client, call, type Schema } from '../../lib/api';
import { MapView, type MapMarker } from '../../components/MapView';
import { Notice, QuoteCard, Sheet, Spinner } from '../../components/ui';
import { fmtNum, fmtTime } from '../../lib/format';

type Report = Schema['Report']['type'];
const STEPS = ['NEW', 'OFFERED', 'ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'HANDED_OVER', 'RESOLVED'] as const;
const stepIndex = (s?: string | null) => {
  if (s === 'PRECONFIRM' || s === 'ESCALATED') return 1;
  const i = STEPS.indexOf((s ?? 'NEW') as (typeof STEPS)[number]);
  return i < 0 ? STEPS.length : i;
};
const VEHICLE_ICON: Record<string, LucideIcon> = { walk: Footprints, two_wheeler: Bike, car: Car, van: Truck };

export function ReportStatus() {
  const { id = '' } = useParams();
  const { t, i18n } = useTranslation();
  const L = i18n.language;
  const [report, setReport] = useState<Report | null | undefined>(undefined);
  const [code, setCode] = useState<string | null>(null);
  const [appealOpen, setAppealOpen] = useState(false);
  const [appealText, setAppealText] = useState('');
  const [appealDone, setAppealDone] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    const sub = client.models.Report.observeQuery({ filter: { id: { eq: id } } }).subscribe({
      next: ({ items, isSynced }) => { const r = items.find((x) => x.id === id) ?? null; if (r || isSynced) setReport(r); },
      error: () => setReport(null),
    });
    client.models.HandoverSecret.get({ id }).then((r) => setCode(r.data?.code ?? null)).catch(() => setCode(null));
    return () => sub.unsubscribe();
  }, [id]);

  // Reporter's screen nudges the offer timeout every 10 s (the scheduled sweep is the backstop).
  useEffect(() => {
    if (!report || !['NEW', 'OFFERED', 'PRECONFIRM', 'ESCALATED'].includes(report.status ?? '')) return;
    const tick = () => void call(client.mutations.checkOffer({ reportId: id })).catch(() => null);
    const iv = setInterval(tick, 10_000);
    return () => clearInterval(iv);
  }, [report?.status, id]); // eslint-disable-line react-hooks/exhaustive-deps

  const markers = useMemo<MapMarker[]>(() => {
    if (!report) return [];
    const list: MapMarker[] = [{ id: 'person', lat: report.lat, lng: report.lng, kind: 'person', color: '#F06A1F', label: report.landmark ?? '' }];
    if (report.officerLat != null && report.officerLng != null && ['ASSIGNED', 'EN_ROUTE', 'ARRIVED'].includes(report.status ?? '')) {
      list.push({ id: 'officer', lat: report.officerLat, lng: report.officerLng, kind: 'officer', color: '#23C98E', pulse: true, label: report.officerName ?? '' });
    }
    return list;
  }, [report]);

  if (report === undefined) return <div className="p-8 grid place-items-center"><Spinner /></div>;
  if (report === null) return <main className="mx-auto max-w-xl p-6"><Notice tone="info">{t('status.gone')}</Notice></main>;

  const st = report.status ?? 'NEW';
  const idx = stepIndex(st);
  const active = ['ASSIGNED', 'EN_ROUTE', 'ARRIVED'].includes(st);
  const closed = ['RESOLVED', 'NOT_FOUND', 'FALSE_REPORT', 'CANCELLED', 'HANDED_OVER'].includes(st);

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 space-y-6">
      <div>
        <p className="text-paper/60 text-sm">{report.landmark} · {fmtTime(report.createdAt, L)}</p>
        <m.h1 key={st} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="text-[1.9rem] font-semibold leading-tight">{t(`statusHeadline.${st}`)}</m.h1>
        <p className="mt-1 text-paper/75">{t(`statusBody.${st}`)}</p>
      </div>

      <ol className="flex gap-1" aria-label={t('status.progress')}>
        {STEPS.map((s, i) => (
          <li key={s} className={`h-1.5 flex-1 rounded-full ${i <= idx ? (st === 'ESCALATED' ? 'bg-ember-500' : 'bg-ok-500') : 'bg-night-600'}`} title={t(`status.${s}`)} />
        ))}
      </ol>

      {st === 'ESCALATED' && <Notice tone="warn">{t('statusBody.ESCALATED_LONG')}</Notice>}

      {active && (
        <section className="rounded-md border border-ok-500/40 bg-ok-500/5 p-6 flex flex-wrap items-center gap-6">
          {(() => { const V = VEHICLE_ICON[report.officerVehicle ?? 'walk'] ?? Footprints; return <span className="grid h-16 w-16 place-items-center rounded-full bg-jade-500/15 text-jade-500" aria-hidden><V className="h-8 w-8" strokeWidth={1.75} /></span>; })()}
          <div className="flex-1 min-w-[12rem]">
            <p className="text-xl font-bold">{report.officerName}</p>
            <p className="text-paper/75">{report.officerNgo} · ★ {fmtNum(report.officerRating, L, 1)} · {t(`vehicle.${report.officerVehicle ?? 'walk'}`)}</p>
          </div>
          {st !== 'ARRIVED' && report.etaMinutes != null && (
            <div className="text-right">
              <p className="text-3xl font-semibold tabular-nums text-ok-500">{fmtNum(Math.max(1, Math.round(report.etaMinutes)), L)}</p>
              <p className="text-sm text-paper/70">{t('status.minAway')}</p>
            </div>
          )}
        </section>
      )}

      {code && !closed && (
        <section className="rounded-md border-2 border-ember-500 p-6 text-center bg-night-800">
          <p className="font-semibold text-ember-400">{t('status.codeTitle')}</p>
          <p className="mt-2 text-6xl font-semibold tracking-[0.35em] tabular-nums pl-[0.35em]" aria-label={code.split('').join(' ')}>{code}</p>
          <p className="mt-2 text-sm text-paper/70">{t('status.codeBody')}</p>
        </section>
      )}

      <MapView className="h-72" ariaLabel={t('status.mapAria')} center={{ lat: report.lat, lng: report.lng }} zoom={14} markers={markers} fitToMarkers={markers.length > 1} />

      {!closed && (
        <p className="text-sm text-paper/65">{t('status.youCanLeave')}</p>
      )}

      {st === 'RESOLVED' && (
        <section className="space-y-4">
          <Notice tone="ok">
            <p className="font-semibold">{t('status.resolvedThanks')}</p>
            {report.wishes?.length ? <p className="mt-1">{t('status.outcome')}: {report.wishes.filter(Boolean).map((w: string | null) => t(`wishes.${w}`)).join(', ')}</p> : null}
            {report.verified && <p className="mt-1">{t('status.starLit')} <Link to="/quest" className="underline">{t('status.seeSky')}</Link></p>}
          </Notice>
          {report.gratitude && report.gratitude !== 'demo_false' && <blockquote className="font-quote text-xl text-paper/90 border-l-2 border-ember-500 pl-4">“{report.gratitude}”<span className="block mt-1 text-sm font-sans text-paper/60">{t('status.gratitudeBy')}</span></blockquote>}
          <QuoteCard compact />
        </section>
      )}

      {st === 'NOT_FOUND' && <Notice tone="info">{t('statusBody.NOT_FOUND_LONG')}</Notice>}

      {st === 'FALSE_REPORT' && (
        <section className="space-y-4">
          <Notice tone="warn">{t('status.falseReason', { reason: report.falseReason ?? '—' })}</Notice>
          {report.appealed || appealDone ? <p className="text-paper/70">{t('status.appealed')}</p> : <button className="btn-ghost" onClick={() => setAppealOpen(true)}>{t('status.appeal')}</button>}
        </section>
      )}

      {!closed && st !== 'ARRIVED' && (
        <button className="btn-ghost w-full" disabled={cancelling} onClick={async () => { setCancelling(true); await call(client.mutations.cancelReport({ reportId: id })).catch(() => null); setCancelling(false); }}>
          {t('status.cancel')}
        </button>
      )}

      <Sheet open={appealOpen} onClose={() => setAppealOpen(false)} title={t('status.appealTitle')}>
        <p className="text-paper/75 mb-4">{t('status.appealBody')}</p>
        <textarea className="field min-h-28 py-4" value={appealText} onChange={(e) => setAppealText(e.target.value.slice(0, 500))} />
        <button className="btn-primary w-full mt-4" disabled={appealText.trim().length < 10} onClick={async () => {
          const r = await call<{ ok: boolean }>(client.mutations.appealReport({ reportId: id, reason: appealText })).catch(() => ({ ok: false }));
          if (r.ok) { setAppealDone(true); setAppealOpen(false); }
        }}>{t('status.appealSend')}</button>
      </Sheet>
    </main>
  );
}
