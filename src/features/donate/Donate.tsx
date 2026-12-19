import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { client, call, type Schema } from '../../lib/api';
import { useSession } from '../../app/session';
import { fmtDate, fmtDateTime, fmtNum } from '../../lib/format';
import { MapView, type MapMarker } from '../../components/MapView';
import { Empty, Notice, PageTitle, Spinner, Stepper } from '../../components/ui';

interface NeedMap { cells: { zone: string; name: string; lat: number; lng: number; demand: number; unmetBeds: number; noBlanket: number; helps: number }[]; lowStock: { id: string; nameEn: string; nameHi: string; area?: string; lat: number; lng: number; blanketsInStock: number }[] }
interface Plan { date: string; quantity: number; forecastMinC: number | null; timeWindow: string; officersNeeded: number; allocations: { zone?: string; shelterId?: string; name: string; blankets: number; reasonEn: string; reasonHi: string }[]; noteEn: string; noteHi: string }
interface Journey { batches: Schema['BlanketBatch']['type'][]; events: { id: string; qrCode: string; placeName?: string; count?: number; at?: string; nightMinTempC?: number; kind?: string }[]; drives: Schema['DriveEvent']['type'][]; totals: { pledged: number; delivered: number; drives: number } }

export function Donate() {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const L = i18n.language;
  const hi = L === 'hi';
  const isDonor = s.groups.includes('DONOR') || s.groups.includes('ADMIN');
  const [need, setNeed] = useState<NeedMap | null>(null);
  const [drives, setDrives] = useState<Schema['DriveEvent']['type'][]>([]);
  const [journey, setJourney] = useState<Journey | null>(null);
  const [qty, setQty] = useState(100);
  const [date, setDate] = useState(new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  const [area, setArea] = useState('');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planSource, setPlanSource] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const loadMine = () => { if (isDonor) call<Journey>(client.queries.batchJourney()).then(setJourney).catch(() => null); };
  useEffect(() => {
    call<NeedMap>(client.queries.needMap()).then(setNeed).catch(() => setNeed({ cells: [], lowStock: [] }));
    const sub = client.models.DriveEvent.observeQuery().subscribe({ next: ({ items }) => setDrives(items) });
    loadMine();
    return () => sub.unsubscribe();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const markers: MapMarker[] = (need?.lowStock ?? []).map((x) => ({ id: x.id, lat: x.lat, lng: x.lng, kind: 'shelter', color: '#93C5FD', label: `${hi ? x.nameHi : x.nameEn}: ${x.blanketsInStock} ${t('donate.blanketsLeft')}` }));

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 space-y-8">
      <PageTitle title={t('donate.title')} sub={t('donate.sub')} />
      <Notice tone="info">{t('donate.dignity')}</Notice>

      <section className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <h2 className="text-xl font-bold mb-2">{t('donate.needMap')}</h2>
          {need ? <MapView className="h-96" ariaLabel={t('donate.needMapAria')} zoom={10.8} heat={need.cells.map((c) => ({ lat: c.lat, lng: c.lng, weight: c.demand }))} markers={markers} /> : <Spinner />}
          <p className="mt-2 text-xs text-paper/55">{t('donate.heatLegend')}</p>
        </div>
        <div className="space-y-3">
          <h2 className="text-xl font-bold">{t('donate.topZones')}</h2>
          <ol className="divide-y divide-white/8 rounded-[16px] border border-white/10">
            {(need?.cells ?? []).slice(0, 6).map((c) => (
              <li key={c.zone} className="px-4 py-3">
                <p className="font-semibold">{c.name}</p>
                <p className="text-sm text-paper/65">{t('donate.zoneLine', { unmet: c.unmetBeds, noBlanket: c.noBlanket })}</p>
              </li>
            ))}
          </ol>
          <h3 className="font-bold">{t('donate.lowStock')}</h3>
          <ul className="space-y-1">
            {(need?.lowStock ?? []).slice(0, 5).map((x) => <li key={x.id} className="flex justify-between gap-2"><span>{hi ? x.nameHi : x.nameEn}</span><span className="text-ember-400 tabular-nums">{x.blanketsInStock}</span></li>)}
          </ul>
        </div>
      </section>

      {isDonor ? (
        <section className="rounded-[20px] border border-ember-500/40 p-5 space-y-4">
          <h2 className="text-xl font-bold">{t('donate.planTitle')}</h2>
          <div className="grid gap-4 sm:grid-cols-3 items-end">
            <div><p className="font-semibold mb-1">{t('donate.qty')}</p><Stepper value={qty} min={10} max={5000} label={t('donate.qty')} onChange={setQty} /></div>
            <label className="block"><span className="block font-semibold mb-1">{t('donate.date')}</span><input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} /></label>
            <label className="block"><span className="block font-semibold mb-1">{t('donate.area')}</span><input className="field" value={area} onChange={(e) => setArea(e.target.value)} placeholder={t('donate.areaPh')} /></label>
          </div>
          <div className="flex flex-wrap gap-2">{[50, 100, 250, 500].map((n) => <button key={n} className="btn-ghost !min-h-12" onClick={() => setQty(n)}>{n}</button>)}</div>
          <button className="btn-primary" disabled={busy} onClick={async () => {
            setBusy(true); setMsg(null);
            const r = await call<{ plan: Plan; source: string }>(client.mutations.planDrive({ quantity: qty, date, area })).catch(() => null);
            setPlan(r?.plan ?? null); setPlanSource(r?.source ?? ''); setBusy(false);
          }}>{busy ? t('common.loading') : t('donate.suggest')}</button>

          {plan && (
            <div className="space-y-3">
              <p className="text-paper/80">{t('donate.planSummary', { window: plan.timeWindow, officers: plan.officersNeeded, temp: plan.forecastMinC != null ? fmtNum(plan.forecastMinC, L, 1) : '—' })}</p>
              <ul className="divide-y divide-white/8 rounded-[14px] border border-white/10">
                {plan.allocations.map((a, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span><span className="font-semibold">{a.name}</span><span className="block text-sm text-paper/60">{hi ? a.reasonHi : a.reasonEn}</span></span>
                    <span className="text-xl font-extrabold text-ember-400 tabular-nums">{a.blankets}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-paper/55">{planSource === 'ai' ? t('donate.byAi') : t('donate.byRules')} {hi ? plan.noteHi : plan.noteEn}</p>
              <button className="btn-primary" disabled={busy} onClick={async () => {
                setBusy(true);
                const d = await call<{ ok: boolean; driveId?: string }>(client.mutations.createDrive({
                  title: t('donate.driveTitle', { n: qty, date: fmtDate(date, L) }), date, blanketsPlanned: qty, timeWindow: plan.timeWindow, plan: JSON.stringify(plan),
                })).catch(() => ({ ok: false }));
                if (d.ok) {
                  const per = Math.min(50, Math.max(5, Math.ceil(qty / 10)));
                  const b = await call<{ ok: boolean; batches: { qrCode: string; quantity: number }[] }>(client.mutations.createBatches({ driveId: (d as { driveId?: string }).driveId, batches: Math.ceil(qty / per), perBatch: per })).catch(() => null);
                  if (b?.ok) await printStickers(b.batches, t('donate.stickerTitle'));
                  setMsg(t('donate.created')); setPlan(null); loadMine();
                }
                setBusy(false);
              }}>{t('donate.accept')}</button>
            </div>
          )}
          {msg && <Notice tone="ok">{msg}</Notice>}
        </section>
      ) : (
        <Notice tone="info">{t('donate.becomeDonor')}</Notice>
      )}

      {journey && (
        <section className="space-y-3">
          <h2 className="text-xl font-bold">{t('donate.journeyTitle')}</h2>
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-[14px] bg-night-800/70 px-4 py-3"><div className="text-2xl font-extrabold tabular-nums">{fmtNum(journey.totals.pledged, L)}</div><div className="text-sm text-paper/70">{t('donate.pledged')}</div></div>
            <div className="rounded-[14px] bg-night-800/70 px-4 py-3"><div className="text-2xl font-extrabold tabular-nums text-ok-500">{fmtNum(journey.totals.delivered, L)}</div><div className="text-sm text-paper/70">{t('donate.delivered')}</div></div>
            <div className="rounded-[14px] bg-night-800/70 px-4 py-3"><div className="text-2xl font-extrabold tabular-nums">{fmtNum(journey.totals.drives, L)}</div><div className="text-sm text-paper/70">{t('donate.drives')}</div></div>
          </div>
          {journey.events.length === 0 ? <Empty title={t('donate.journeyEmpty')} /> : (
            <ol className="relative border-l-2 border-ember-500/50 ml-2 space-y-4">
              {journey.events.slice(0, 15).map((e) => (
                <li key={e.id} className="pl-5">
                  <span className="absolute -left-[7px] mt-1.5 h-3 w-3 rounded-full bg-ember-500" aria-hidden />
                  <p className="font-quote text-lg">{e.count ? t('donate.journeyLine', { n: e.count, place: e.placeName, temp: e.nightMinTempC != null ? fmtNum(e.nightMinTempC, L, 1) : '—' }) : t('donate.journeyReceived', { place: e.placeName })}</p>
                  <p className="text-sm text-paper/60">{fmtDateTime(e.at, L)} · {e.qrCode}</p>
                </li>
              ))}
            </ol>
          )}
          {journey.batches.length > 0 && <button className="btn-ghost" onClick={() => void printStickers(journey.batches.map((b) => ({ qrCode: b.qrCode, quantity: b.quantity })), t('donate.stickerTitle'))}>{t('donate.reprint')}</button>}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-xl font-bold">{t('donate.drivesTitle')}</h2>
        {drives.length === 0 && <Empty title={t('donate.noDrives')} />}
        {drives.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).map((d) => {
          const pct = d.blanketsPlanned ? Math.min(100, Math.round(((d.blanketsHandedOver ?? 0) / d.blanketsPlanned) * 100)) : 0;
          const joined = (d.volunteerIds ?? []).includes(s.userId ?? '');
          return (
            <article key={d.id} className="rounded-[16px] border border-white/10 bg-night-800/50 p-4 space-y-2">
              <div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold">{d.title}</h3><span className="text-sm text-paper/60">{fmtDate(d.date, L)} · {d.timeWindow} · {t(`driveStatus.${d.status ?? 'PLANNED'}`)}</span></div>
              {d.zoneNames?.length ? <p className="text-sm text-paper/70">{d.zoneNames.filter(Boolean).join(', ')}</p> : null}
              <div className="h-3 rounded-full bg-night-600 overflow-hidden" role="progressbar" aria-valuenow={d.blanketsHandedOver ?? 0} aria-valuemax={d.blanketsPlanned ?? 0}><div className="h-full bg-linear-to-r from-ember-500 to-ember-600" style={{ width: `${pct}%` }} /></div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm tabular-nums">{t('donate.progress', { done: d.blanketsHandedOver ?? 0, total: d.blanketsPlanned ?? 0 })} · {t('donate.volunteers', { n: (d.volunteerIds ?? []).length })}</p>
                {d.status !== 'DONE' && <button className="btn-ghost !min-h-12" onClick={() => void call(client.mutations.joinDrive({ driveId: d.id }))}>{joined ? t('donate.leave') : t('donate.join')}</button>}
              </div>
            </article>
          );
        })}
      </section>
    </main>
  );
}

/** Printable A4 sheet of QR stickers, one per batch (pdf-lib + qrcode). */
async function printStickers(batches: { qrCode: string; quantity: number }[], title: string) {
  const [{ PDFDocument, StandardFonts, rgb }, QR] = await Promise.all([import('pdf-lib'), import('qrcode')]);
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([595, 842]);
  const cols = 3, w = 180, h = 200, x0 = 25, y0 = 790;
  for (let i = 0; i < batches.length; i++) {
    const slot = i % 12;
    if (i > 0 && slot === 0) page = doc.addPage([595, 842]);
    const col = slot % cols, row = Math.floor(slot / cols);
    const x = x0 + col * (w + 10), y = y0 - (row + 1) * h;
    const png = await doc.embedPng(await QR.toDataURL(batches[i].qrCode, { margin: 1, width: 300 }));
    page.drawRectangle({ x, y, width: w, height: h - 8, borderColor: rgb(0.85, 0.5, 0.1), borderWidth: 1 });
    page.drawImage(png, { x: x + 30, y: y + 50, width: 120, height: 120 });
    page.drawText(batches[i].qrCode, { x: x + 20, y: y + 32, size: 12, font });
    page.drawText(`WarmRoute | ${batches[i].quantity} blankets`, { x: x + 20, y: y + 14, size: 9, font, color: rgb(0.3, 0.3, 0.35) });
  }
  void title;
  const blob = new Blob([(await doc.save()) as BlobPart], { type: 'application/pdf' });
  window.open(URL.createObjectURL(blob), '_blank');
}
