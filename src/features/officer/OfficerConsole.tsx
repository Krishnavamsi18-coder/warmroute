import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BedDouble, Soup, Stethoscope, Hand } from 'lucide-react';
import { BlanketIcon } from '../../components/icons';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, m } from 'framer-motion';
import { client, call, type Schema } from '../../lib/api';
import { useSession } from '../../app/session';
import { useOverview } from '../../app/useOverview';
import { getPosition, watchPosition } from '../../lib/geolocation';
import { routeLine, googleMapsLink } from '../../lib/geo';
import { speak } from '../../lib/speech';
import { fmtNum, fmtTime } from '../../lib/format';
import { MapView, type MapMarker } from '../../components/MapView';
import { QrScanner } from '../../components/QrScanner';
import { Notice, QuoteCard, ReadAloud, Ring, Sheet, Spinner, Stepper, Toggle, useCountdown } from '../../components/ui';
import { HOSPITALS } from '../../content/hospitals';
import { haversineKm } from '../../../shared/geo';
import { officerTitles } from '../../../shared/points';

type Offer = Schema['Offer']['type'];
const VEHICLES = ['walk', 'two_wheeler', 'car', 'van'] as const;
const WISHES = ['blanket', 'shelter', 'food', 'medical', 'left_alone'] as const;
const WISH_ICON: Record<string, (p: { className?: string }) => React.ReactNode> = {
  blanket: (p) => <BlanketIcon {...p} />, shelter: (p) => <BedDouble {...p} strokeWidth={1.75} />, food: (p) => <Soup {...p} strokeWidth={1.75} />,
  medical: (p) => <Stethoscope {...p} strokeWidth={1.75} />, left_alone: (p) => <Hand {...p} strokeWidth={1.75} />,
};
const PUSH_EVERY_MS = 15_000;
const HIDDEN_STOP_MS = 10 * 60_000;

export function OfficerConsole() {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const L = i18n.language;
  const { data, reload } = useOverview();
  const officer = data?.officer;
  const [offers, setOffers] = useState<Offer[]>([]);
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const [permOpen, setPermOpen] = useState(false);
  const [dutyBusy, setDutyBusy] = useState(false);
  const [dutyErr, setDutyErr] = useState<string | null>(null);
  const [vehicle, setVehicle] = useState<string>('walk');
  const [blankets, setBlankets] = useState(0);
  const onDuty = !!officer?.onDuty;
  const lastPush = useRef(0);
  const stopWatch = useRef<null | (() => void)>(null);
  const hiddenAt = useRef<number | null>(null);

  useEffect(() => {
    if (officer) { setVehicle(officer.vehicleType ?? 'walk'); setBlankets(officer.blanketsInHand ?? 0); }
  }, [officer?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live offers / jobs addressed to me (owner-scoped subscription).
  useEffect(() => {
    if (!s.userId) return;
    const sub = client.models.Offer.observeQuery({ filter: { owner: { eq: s.userId } } }).subscribe({
      next: ({ items }) => setOffers(items),
      error: () => undefined,
    });
    return () => sub.unsubscribe();
  }, [s.userId]);

  const now = Date.now();
  const direct = offers.filter((o) => o.status === 'PENDING' && o.kind !== 'OPEN' && o.expiresAt && new Date(o.expiresAt).getTime() > now - 2000)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
  const openJobs = offers.filter((o) => o.status === 'PENDING' && o.kind === 'OPEN' && o.expiresAt && new Date(o.expiresAt).getTime() > now);
  const job = offers.find((o) => o.status === 'ACCEPTED');

  // Foreground location while On Duty only (cleared on Off Duty, sign-out, or tab hidden > 10 min).
  const startWatch = useCallback(() => {
    stopWatch.current?.();
    stopWatch.current = watchPosition((lat, lng) => {
      setMe({ lat, lng });
      if (Date.now() - lastPush.current >= PUSH_EVERY_MS) {
        lastPush.current = Date.now();
        void call(client.mutations.pushLocation({ lat, lng })).catch(() => null);
      }
    }, () => undefined);
  }, []);

  useEffect(() => {
    if (!onDuty) { stopWatch.current?.(); stopWatch.current = null; return; }
    startWatch();
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt.current = Date.now();
      else {
        if (hiddenAt.current && Date.now() - hiddenAt.current > HIDDEN_STOP_MS) startWatch();
        hiddenAt.current = null;
      }
    };
    const hiddenTimer = setInterval(() => {
      if (hiddenAt.current && Date.now() - hiddenAt.current > HIDDEN_STOP_MS) { stopWatch.current?.(); stopWatch.current = null; }
    }, 30_000);
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); clearInterval(hiddenTimer); stopWatch.current?.(); stopWatch.current = null; };
  }, [onDuty, startWatch]);

  // Officer screens also nudge their pending offer's timeout.
  useEffect(() => {
    if (!direct) return;
    const iv = setInterval(() => void call(client.mutations.checkOffer({ reportId: direct.reportId })).catch(() => null), 10_000);
    return () => clearInterval(iv);
  }, [direct?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function goOnDuty() {
    setPermOpen(false); setDutyBusy(true); setDutyErr(null);
    const p = await getPosition();
    if (!p.ok) { setDutyErr(t(`officer.locFail.${p.reason}`)); setDutyBusy(false); return; }
    setMe({ lat: p.lat, lng: p.lng });
    const r = await call<{ ok: boolean; error?: string }>(client.mutations.setDuty({ onDuty: true, lat: p.lat, lng: p.lng, vehicleType: vehicle, blanketsInHand: blankets })).catch(() => ({ ok: false, error: 'network' }));
    if (!r.ok) setDutyErr(t(`officer.err.${r.error}`, { defaultValue: t('officer.err.network') }));
    await reload();
    setDutyBusy(false);
  }
  async function goOffDuty() {
    setDutyBusy(true);
    await call(client.mutations.setDuty({ onDuty: false })).catch(() => null);
    stopWatch.current?.();
    await reload();
    setDutyBusy(false);
  }

  if (!data) return <div className="p-8 grid place-items-center"><Spinner /></div>;
  if (!officer || officer.verificationStatus !== 'APPROVED') {
    return (
      <main className="mx-auto max-w-xl px-4 py-8 space-y-4">
        <h1 className="text-2xl font-bold">{t('officer.notVerifiedTitle')}</h1>
        <p className="text-paper/75">{t('officer.notVerifiedBody')}</p>
        <Link to="/apply/officer" className="btn-primary">{t('officer.apply')}</Link>
      </main>
    );
  }

  const titles = officerTitles(officer.jobsCompleted ?? 0, officer.coldJobs ?? 0);

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-paper/60">{officer.ngoName}</p>
          <h1 className="text-[1.9rem] font-semibold leading-tight">{onDuty ? t('officer.onDutyTitle') : t('officer.offDutyTitle')}</h1>
        </div>
        <button className={`btn !min-h-16 !px-8 text-lg ${onDuty ? 'bg-ok-500 text-night-950' : 'btn-primary'}`} disabled={dutyBusy || !!job}
          onClick={() => (onDuty ? void goOffDuty() : setPermOpen(true))} aria-pressed={onDuty}>
          {dutyBusy ? <Spinner label="" /> : onDuty ? t('officer.goOff') : t('officer.goOn')}
        </button>
      </div>
      {dutyErr && <Notice tone="error">{dutyErr}</Notice>}

      {job ? (
        <ActiveJob job={job} me={me ?? (officer.lat != null ? { lat: officer.lat, lng: officer.lng! } : null)} vehicle={vehicle} blanketsInHand={blankets} onDone={() => void reload()} />
      ) : (
        <>
          <section className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-md bg-night-800/70 border border-white/8 p-4">
              <p className="font-semibold mb-2">{t('officer.blankets')}</p>
              <Stepper big value={blankets} min={0} max={500} label={t('officer.blankets')} onChange={(v) => { setBlankets(v); void call(client.mutations.setBlankets({ count: v })).catch(() => null); }} />
            </div>
            <div className="rounded-md bg-night-800/70 border border-white/8 p-4">
              <p className="font-semibold mb-2">{t('officer.vehicle')}</p>
              <div className="grid grid-cols-2 gap-2">
                {VEHICLES.map((v) => (
                  <button key={v} aria-pressed={vehicle === v} className={`min-h-12 rounded-sm border ${vehicle === v ? 'border-ember-500 bg-ember-500/15' : 'border-white/15'}`}
                    onClick={() => { setVehicle(v); if (onDuty && me) void call(client.mutations.setDuty({ onDuty: true, lat: me.lat, lng: me.lng, vehicleType: v })); }}>
                    {t(`vehicle.${v}`)}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {onDuty && !direct && openJobs.length === 0 && (
            <div className="rounded-md border border-white/10 p-6 text-center bg-[radial-gradient(60%_80%_at_50%_0%,rgba(34,197,94,.12),transparent)]">
              <p className="text-lg font-semibold">{t('officer.waiting')}</p>
              <p className="text-paper/65 mt-1">{t('officer.waitingBody')}</p>
            </div>
          )}

          {openJobs.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-xl font-bold">{t('officer.openJobs')}</h2>
              {openJobs.map((o) => <OpenJobRow key={o.id} offer={o} />)}
            </section>
          )}

          <section className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-md bg-night-800/70 px-4 py-4"><div className="text-2xl font-semibold tabular-nums">{fmtNum(officer.jobsCompleted ?? 0, L)}</div><div className="text-sm text-paper/70">{t('officer.jobs')}</div></div>
            <div className="rounded-md bg-night-800/70 px-4 py-4"><div className="text-2xl font-semibold tabular-nums text-frost-300">{fmtNum(officer.coldJobs ?? 0, L)}</div><div className="text-sm text-paper/70">{t('officer.coldJobs')}</div></div>
            <div className="rounded-md bg-night-800/70 px-4 py-4"><div className="text-2xl font-semibold tabular-nums text-ember-400">{fmtNum(officer.nightStreak ?? 0, L)}</div><div className="text-sm text-paper/70">{t('officer.streak')}</div></div>
            <div className="rounded-md bg-night-800/70 px-4 py-4"><div className="text-2xl font-semibold tabular-nums">★ {fmtNum(officer.rating ?? 0, L, 1)}</div><div className="text-sm text-paper/70">{t('officer.rating')}</div></div>
          </section>
          {titles.length > 0 && (
            <div className="flex flex-wrap gap-2" aria-label={t('officer.titles')}>
              {titles.map((x) => <span key={x} className="rounded-full border border-ember-500/50 px-4 py-2 text-ember-400 font-semibold">{t(`titles.${x}`)}</span>)}
            </div>
          )}
          <QuoteCard compact seed={data.state?.quoteOfTheDayId} tempC={data.state?.nightMinTempC ?? null} />
        </>
      )}

      <AnimatePresence>{direct && !job && <OfferCard key={direct.id} offer={direct} />}</AnimatePresence>

      <Sheet open={permOpen} onClose={() => setPermOpen(false)} title={t('officer.permTitle')}>
        <p className="text-paper/80">{t('officer.permBody')}</p>
        <button className="btn-primary w-full mt-4" onClick={() => void goOnDuty()}>{t('officer.permAllow')}</button>
      </Sheet>
    </main>
  );
}

function OpenJobRow({ offer }: { offer: Offer }) {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="rounded-md border border-ember-500/40 bg-ember-500/5 p-4 flex flex-wrap items-center gap-4">
      <div className="flex-1 min-w-[12rem]">
        <p className="font-semibold">{offer.landmark}</p>
        <p className="text-sm text-paper/70">{t('officer.people', { n: offer.peopleCount ?? 1 })} · {fmtNum(offer.distanceKm, i18n.language, 1)} km{offer.needs?.length ? ` · ${offer.needs.filter(Boolean).map((n: string | null) => t(`needs.${n}`)).join(', ')}` : ''}</p>
        {msg && <p className="text-sm text-ember-400">{msg}</p>}
      </div>
      <button className="btn-primary" disabled={busy} onClick={async () => {
        setBusy(true);
        const r = await call<{ ok: boolean; reason?: string }>(client.mutations.respondOffer({ offerId: offer.id, accept: true })).catch(() => ({ ok: false, reason: 'network' }));
        if (!r.ok) setMsg(t(`officer.offerErr.${r.reason}`, { defaultValue: t('officer.offerErr.network') }));
        setBusy(false);
      }}>{t('officer.takeJob')}</button>
    </div>
  );
}

/** Full-screen 60-second offer with a Polly voice alert in the officer's language. */
function OfferCard({ offer }: { offer: Offer }) {
  const { t, i18n } = useTranslation();
  const left = useCountdown(offer.expiresAt);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const spoken = useRef(false);
  const hi = i18n.language === 'hi';
  const needs = (offer.needs ?? []).filter(Boolean).map((n: string | null) => t(`needs.${n}`)).join(', ');
  useEffect(() => {
    if (spoken.current) return;
    spoken.current = true;
    const text = t('officer.voiceAlert', { landmark: offer.landmark, n: offer.peopleCount ?? 1, needs: needs || t('officer.noNeeds'), eta: Math.round(offer.etaMinutes ?? 0) });
    if ('vibrate' in navigator) navigator.vibrate?.([300, 150, 300]);
    void speak(text, hi ? 'hi' : 'en');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const respond = async (accept: boolean) => {
    setBusy(true);
    const r = await call<{ ok: boolean; reason?: string }>(client.mutations.respondOffer({ offerId: offer.id, accept })).catch(() => ({ ok: false, reason: 'network' }));
    if (!r.ok && accept) setMsg(t(`officer.offerErr.${r.reason}`, { defaultValue: t('officer.offerErr.network') }));
    setBusy(false);
  };
  return (
    <m.div className="fixed inset-0 z-50 bg-night-950/97 backdrop-blur flex flex-col p-6 overflow-y-auto" initial={{ opacity: 0, scale: 1.02 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} role="alertdialog" aria-modal="true" aria-labelledby="offer-title">
      <div className="mx-auto w-full max-w-lg flex-1 flex flex-col gap-6 justify-center">
        {offer.kind === 'PRECONFIRM' && <Notice tone="warn">{t('officer.preconfirm')}</Notice>}
        <div className="flex items-center gap-6">
          <Ring seconds={left} total={60} size={112}><span className="text-3xl font-semibold tabular-nums">{left}</span></Ring>
          <div>
            <p className="text-ember-400 font-semibold">{t('officer.newRequest')}</p>
            <h2 id="offer-title" className="text-2xl font-semibold leading-tight">{offer.landmark}</h2>
          </div>
        </div>
        <dl className="grid grid-cols-3 gap-4 text-center">
          <div className="rounded-sm bg-night-800 py-4"><dt className="text-xs text-paper/60">{t('officer.peopleLabel')}</dt><dd className="text-2xl font-semibold">{offer.peopleCount}</dd></div>
          <div className="rounded-sm bg-night-800 py-4"><dt className="text-xs text-paper/60">{t('officer.eta')}</dt><dd className="text-2xl font-semibold">{Math.round(offer.etaMinutes ?? 0)}′</dd></div>
          <div className="rounded-sm bg-night-800 py-4"><dt className="text-xs text-paper/60">{t('officer.distance')}</dt><dd className="text-2xl font-semibold">{fmtNum(offer.distanceKm, i18n.language, 1)}</dd></div>
        </dl>
        {needs && <p className="text-lg"><span className="text-paper/60">{t('officer.needsLabel')}: </span>{needs}</p>}
        {offer.note && <p className="text-paper/85 italic">“{offer.note}”</p>}
        {msg && <Notice tone="warn">{msg}</Notice>}
        <div className="grid grid-cols-2 gap-4">
          <button className="btn-ghost !min-h-16 text-lg" disabled={busy} onClick={() => void respond(false)}>{t('officer.decline')}</button>
          <button className="btn !min-h-16 text-lg bg-ok-500 text-night-950 font-semibold" disabled={busy || left <= 0} onClick={() => void respond(true)}>{offer.kind === 'PRECONFIRM' ? t('officer.go') : t('officer.accept')}</button>
        </div>
      </div>
    </m.div>
  );
}

type ShelterOpt = { id: string; nameEn: string; nameHi: string; area?: string; category: string; lat: number; lng: number; free: number; etaMinutes: number; etaSource: string; distanceKm: number; qualityScore?: number; womenStaff?: boolean; hasHotWater?: boolean };

function ActiveJob({ job, me, vehicle, blanketsInHand, onDone }: { job: Offer; me: { lat: number; lng: number } | null; vehicle: string; blanketsInHand: number; onDone: () => void }) {
  const { t, i18n } = useTranslation();
  const hi = i18n.language === 'hi';
  const [route, setRoute] = useState<[number, number][] | null>(null);
  const [routeInfo, setRouteInfo] = useState<{ minutes: number; km: number } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'error' | 'ok' | 'warn'; text: string } | null>(null);
  const [falseOpen, setFalseOpen] = useState(false);
  const [falseReason, setFalseReason] = useState('');
  const [falseNote, setFalseNote] = useState('');
  const [wishes, setWishes] = useState<string[]>([]);
  const [blanketOpen, setBlanketOpen] = useState(false);
  const [blanketCount, setBlanketCount] = useState(job.peopleCount ?? 1);
  const [batch, setBatch] = useState<string | null>(null);
  const [scan, setScan] = useState(false);
  const [shelters, setShelters] = useState<ShelterOpt[] | null>(null);
  const [gratitude, setGratitude] = useState('');
  const [completed, setCompleted] = useState<string[] | null>(null);
  const js = job.jobStatus ?? 'ASSIGNED';
  const sinceArrival = job.arrivedAt ? Math.floor((Date.now() - new Date(job.arrivedAt).getTime()) / 1000) : 0;
  const [, force] = useState(0);
  useEffect(() => { const iv = setInterval(() => force((x) => x + 1), 1000); return () => clearInterval(iv); }, []);
  const holdLeft = useCountdown(job.holdExpiresAt);

  const target = job.holdId && job.holdShelterLat != null ? { lat: job.holdShelterLat, lng: job.holdShelterLng! } : { lat: job.lat!, lng: job.lng! };
  useEffect(() => {
    if (!me) return;
    void routeLine(me, target, vehicle === 'walk' || job.holdId ? 'Pedestrian' : 'Car').then((r) => { if (r) { setRoute(r.coords); setRouteInfo({ minutes: r.minutes, km: r.km }); } });
  }, [me?.lat, me?.lng, target.lat, target.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  const markers = useMemo<MapMarker[]>(() => {
    const list: MapMarker[] = [{ id: 'person', lat: job.lat!, lng: job.lng!, kind: 'person', color: '#F06A1F', label: job.landmark ?? '' }];
    if (me) list.push({ id: 'me', lat: me.lat, lng: me.lng, kind: 'officer', color: '#23C98E', pulse: true, label: t('officer.you') });
    if (job.holdShelterLat != null) list.push({ id: 'shelter', lat: job.holdShelterLat, lng: job.holdShelterLng!, kind: 'shelter', color: '#9CC9FF', label: job.holdShelterName ?? '' });
    return list;
  }, [job, me, t]);

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(true); setMsg(null);
    const r = await call<{ ok: boolean; error?: string; titles?: string[]; waitSeconds?: number }>(client.mutations.jobAction({ offerId: job.id, action, ...extra })).catch(() => ({ ok: false, error: 'network' }) as { ok: boolean; error?: string });
    setBusy(false);
    if (!r.ok) setMsg({ tone: 'error', text: t(`officer.jobErr.${r.error}`, { defaultValue: t('officer.jobErr.network') }) });
    return r;
  };

  if (completed) {
    return (
      <section className="space-y-4">
        <Notice tone="ok"><p className="text-lg font-bold">{t('officer.completed')}</p></Notice>
        {completed.length > 0 && <div className="flex flex-wrap gap-2">{completed.map((x) => <span key={x} className="rounded-full border border-ember-500/50 px-4 py-2 text-ember-400 font-semibold">{t(`titles.${x}`)}</span>)}</div>}
        <QuoteCard />
        <button className="btn-primary w-full" onClick={onDone}>{t('officer.backToDuty')}</button>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div className="rounded-md border border-ok-500/40 bg-ok-500/5 p-4">
        <p className="text-ok-500 font-semibold">{t(`jobStatus.${js}`, { defaultValue: js })}</p>
        <h2 className="text-2xl font-semibold">{job.landmark}</h2>
        <p className="text-paper/75">{t('officer.people', { n: job.peopleCount ?? 1 })}{job.needs?.length ? ` · ${job.needs.filter(Boolean).map((n: string | null) => t(`needs.${n}`)).join(', ')}` : ''}</p>
        {job.note && <p className="mt-1 italic text-paper/80">“{job.note}”</p>}
      </div>

      <MapView className="h-64" ariaLabel={t('officer.mapAria')} markers={markers} line={route} fitToMarkers center={target} zoom={14} />
      <div className="flex flex-wrap gap-4 items-center">
        {routeInfo && <p className="text-paper/80">{t('officer.routeInfo', { min: routeInfo.minutes, km: routeInfo.km })}</p>}
        <a className="btn-ghost" href={googleMapsLink(target.lat, target.lng)} target="_blank" rel="noreferrer">{t('officer.openGoogleMaps')}</a>
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      {js === 'ASSIGNED' && <button className="btn-primary w-full !min-h-16 text-lg" disabled={busy} onClick={() => void act('ARRIVED')}>{t('officer.arrived')}</button>}

      {js === 'ARRIVED' && (
        <div className="space-y-4">
          <div className="rounded-md bg-night-800/70 p-4">
            <label className="block font-semibold" htmlFor="code">{t('officer.enterCode')}</label>
            <div className="mt-2 flex gap-2">
              <input id="code" inputMode="numeric" pattern="[0-9]*" maxLength={4} className="field text-center text-3xl tracking-[0.5em] font-semibold" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))} />
              <button className="btn-primary" disabled={code.length !== 4 || busy} onClick={() => void act('HANDOVER', { code })}>{t('officer.verify')}</button>
            </div>
          </div>
          <button className="btn-ghost w-full" disabled={busy} onClick={() => void act('FOUND')}>{t('officer.foundNoReporter')}</button>
          <button className="btn-ghost w-full" disabled={busy} onClick={() => void act('NOT_FOUND')}>{t('officer.notFound')}</button>
          <button className="btn w-full border border-danger-500/60 text-red-200" disabled={busy || sinceArrival < 120} onClick={() => setFalseOpen(true)}>
            {sinceArrival < 120 ? t('officer.falseWait', { s: 120 - sinceArrival }) : t('officer.falseReport')}
          </button>
        </div>
      )}

      {['HANDED_OVER', 'GUIDING', 'AT_SHELTER'].includes(js) && (
        <div className="space-y-4">
          <div className="rounded-md border border-ember-500/50 p-4 bg-ember-500/5">
            <h3 className="text-2xl font-semibold">{t('wishes.title')}</h3>
            <p className="mt-1 font-semibold text-ember-400">{t('wishes.askFirst')}</p>
            <ReadAloud className="mt-4" lang="hi" text={t('wishes.readAllHi')} label={t('wishes.readAll')} />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {WISHES.map((w) => {
              const on = wishes.includes(w);
              return (
                <button key={w} aria-pressed={on} className={`rounded-md border-2 min-h-28 p-4 flex flex-col items-center justify-center gap-1 text-center ${on ? 'border-ember-500 bg-ember-500/15' : 'border-white/15 bg-night-800/60'}`}
                  onClick={() => {
                    void speak(t(`wishes.speakHi.${w}`), 'hi');
                    setWishes(on ? wishes.filter((x) => x !== w) : [...wishes, w]);
                    if (!on && w === 'blanket') setBlanketOpen(true);
                    if (!on && w === 'shelter' && !shelters) void call<{ shelters: ShelterOpt[] }>(client.queries.shelterOptions({ offerId: job.id, beds: job.peopleCount ?? 1 })).then((r) => setShelters(r.shelters ?? [])).catch(() => setShelters([]));
                  }}>
                  <span className="text-ember-400" aria-hidden>{WISH_ICON[w]?.({ className: 'h-10 w-10' })}</span>
                  <span className="font-bold text-lg leading-tight">{t(`wishes.${w}`)}</span>
                  <span className="text-sm text-paper/70" lang="hi">{t(`wishes.hiLabel.${w}`)}</span>
                </button>
              );
            })}
          </div>

          {(job.blanketsGiven ?? 0) > 0 && <Notice tone="ok">{t('officer.blanketsGiven', { n: job.blanketsGiven })}</Notice>}
          {wishes.includes('left_alone') && !wishes.includes('blanket') && <Notice tone="info">{t('wishes.leftAloneNote')}</Notice>}
          {wishes.includes('medical') && (
            <div className="rounded-md border border-danger-500/50 p-4 space-y-4">
              <a href="tel:112" className="btn-danger w-full !min-h-14">{t('home.call112')}</a>
              <p className="text-sm text-paper/70">{t('wishes.noMedicalAdvice')}</p>
              <ul className="space-y-1">
                {HOSPITALS.map((h) => ({ ...h, km: haversineKm(job.lat!, job.lng!, h.lat, h.lng) })).sort((a, b) => a.km - b.km).slice(0, 3).map((h) => (
                  <li key={h.nameEn}><a className="flex justify-between min-h-12 items-center underline-offset-4 hover:underline" href={googleMapsLink(h.lat, h.lng)} target="_blank" rel="noreferrer"><span>{hi ? h.nameHi : h.nameEn}</span><span className="text-paper/60">{fmtNum(h.km, i18n.language, 1)} km</span></a></li>
                ))}
              </ul>
            </div>
          )}

          {wishes.includes('shelter') && (
            <div className="space-y-2">
              <h3 className="font-bold text-lg">{t('officer.shelterTitle')}</h3>
              {job.holdId ? (
                <Notice tone={js === 'AT_SHELTER' ? 'ok' : 'info'}>
                  {js === 'AT_SHELTER' ? t('officer.atShelter', { name: job.holdShelterName }) : t('officer.holdActive', { name: job.holdShelterName, min: Math.floor(holdLeft / 60) })}
                </Notice>
              ) : shelters === null ? <Spinner /> : shelters.length === 0 ? <Notice tone="warn">{t('officer.noShelter')}</Notice> : (
                <ul className="space-y-2">
                  {shelters.map((x) => (
                    <li key={x.id} className="rounded-md border border-white/10 bg-night-800/60 p-4 flex items-center gap-4">
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold truncate">{hi ? x.nameHi : x.nameEn}</p>
                        <p className="text-sm text-paper/65">{t(`category.${x.category}`)} · {t('officer.freeBeds', { n: x.free })} · {Math.round(x.etaMinutes)} {t('officer.min')} · ★ {fmtNum(x.qualityScore, i18n.language, 1)}</p>
                      </div>
                      <button className="btn-primary shrink-0" disabled={busy} onClick={async () => { const r = await act('HOLD_BED', { shelterId: x.id, beds: job.peopleCount ?? 1 }); if (r.ok) setMsg({ tone: 'ok', text: t('officer.holdDone') }); }}>{t('officer.hold')}</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <label className="block">
            <span className="block mb-1 font-semibold">{t('officer.gratitude')}</span>
            <input className="field" value={gratitude} onChange={(e) => setGratitude(e.target.value.slice(0, 200))} placeholder={t('officer.gratitudePh')} />
            <span className="block mt-1 text-sm text-paper/60">{t('officer.gratitudeHint')}</span>
          </label>
          <button className="btn-primary w-full !min-h-16 text-lg" disabled={busy || wishes.length === 0} onClick={async () => {
            const r = await act('COMPLETE', { wishes, gratitude });
            if (r.ok) setCompleted((r as { titles?: string[] }).titles ?? []);
          }}>{t('officer.complete')}</button>
          <p className="text-xs text-paper/50">{t('officer.completeHint')}</p>
        </div>
      )}

      <Sheet open={blanketOpen} onClose={() => setBlanketOpen(false)} title={t('officer.giveBlanket')}>
        <div className="space-y-4">
          <Stepper value={blanketCount} min={1} max={Math.max(1, Math.min(20, blanketsInHand || 20))} onChange={setBlanketCount} label={t('officer.blankets')} />
          {batch ? <Notice tone="ok">{t('officer.batchLinked', { code: batch })}</Notice> : scan ? <QrScanner onCode={(c) => { setBatch(c); setScan(false); }} /> : (
            <button className="btn-ghost w-full" onClick={() => setScan(true)}>{t('officer.scanBatch')}</button>
          )}
          <button className="btn-primary w-full" disabled={busy} onClick={async () => {
            const r = await act('GIVE_BLANKET', { count: blanketCount, batchCode: batch ?? undefined });
            if (r.ok) { setBlanketOpen(false); setMsg({ tone: 'ok', text: t('officer.blanketsGiven', { n: blanketCount }) }); }
          }}>{t('officer.confirmBlanket')}</button>
        </div>
      </Sheet>

      <Sheet open={falseOpen} onClose={() => setFalseOpen(false)} title={t('officer.falseTitle')}>
        <div className="space-y-4">
          <p className="text-paper/75">{t('officer.falseBody')}</p>
          <select className="field" value={falseReason} onChange={(e) => setFalseReason(e.target.value)}>
            <option value="">{t('officer.falsePick')}</option>
            {['no_one_ever', 'prank_admitted', 'wrong_on_purpose', 'repeat_fake'].map((r) => <option key={r} value={t(`officer.falseReasons.${r}`)}>{t(`officer.falseReasons.${r}`)}</option>)}
          </select>
          <textarea className="field min-h-24 py-4" placeholder={t('officer.falseNotePh')} value={falseNote} onChange={(e) => setFalseNote(e.target.value.slice(0, 280))} />
          <button className="btn-danger w-full" disabled={!falseReason || falseNote.trim().length < 5 || busy} onClick={async () => { const r = await act('FALSE_REPORT', { reason: falseReason, note: falseNote }); if (r.ok) { setFalseOpen(false); onDone(); } }}>{t('officer.falseConfirm')}</button>
        </div>
      </Sheet>
      <p className="text-xs text-paper/50">{t('officer.acceptedAt', { time: fmtTime(job.updatedAt, i18n.language) })}</p>
    </section>
  );
}

export { Toggle };
