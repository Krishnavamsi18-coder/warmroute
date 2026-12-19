import { useEffect, useRef, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import { client, call } from '../../lib/api';
import { getPosition } from '../../lib/geolocation';
import { reverseGeocode, searchPlaces, type PlaceHit } from '../../lib/geo';
import { MapView } from '../../components/MapView';
import { Chip, MicButton, Notice, Stepper, Spinner } from '../../components/ui';
import { NEEDS } from '../../../shared/priority';
import { inDelhi, DELHI_CENTER } from '../../../shared/geo';

type Phase = 'explain' | 'locating' | 'form';

export function ReportFlow() {
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const [phase, setPhase] = useState<Phase>('explain');
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [locNote, setLocNote] = useState<string | null>(null);
  const [landmark, setLandmark] = useState('');
  const [landmarkTouched, setLandmarkTouched] = useState(false);
  const [people, setPeople] = useState(1);
  const [needs, setNeeds] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [suggested, setSuggested] = useState<string[]>([]);
  const [show112, setShow112] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ code: string; openReportId?: string } | null>(null);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const geoSeq = useRef(0);

  const useMyLocation = async () => {
    setPhase('locating');
    const r = await getPosition();
    if (r.ok) {
      if (!inDelhi(r.lat, r.lng)) { setLocNote(t('report.outsideDelhiPin')); setPin({ ...DELHI_CENTER }); }
      else setPin({ lat: r.lat, lng: r.lng });
    } else {
      setLocNote(t(`report.locFail.${r.reason}`));
      setPin({ ...DELHI_CENTER });
    }
    setPhase('form');
  };

  // Landmark auto-fill via Amazon Location reverse geocoding (user can edit).
  useEffect(() => {
    if (!pin || landmarkTouched) return;
    const seq = ++geoSeq.current;
    void reverseGeocode(pin.lat, pin.lng, i18n.language).then((l) => { if (seq === geoSeq.current && l) setLandmark(l); });
  }, [pin, landmarkTouched, i18n.language]);

  // Landmark search (Delhi only), debounced.
  useEffect(() => {
    if (query.trim().length < 3) { setHits([]); return; }
    const id = setTimeout(() => void searchPlaces(query, pin ?? undefined).then(setHits), 350);
    return () => clearTimeout(id);
  }, [query, pin]);

  // Triage suggestions from the note (keyword rules, or Bedrock when enabled). Suggests only — the user confirms.
  useEffect(() => {
    if (note.trim().length < 6) { setSuggested([]); return; }
    const id = setTimeout(async () => {
      try {
        const r = await call<{ needs: string[]; notResponding: boolean; peopleCount?: number }>(client.mutations.triageNote({ text: note }));
        setSuggested(r.needs.filter((n) => !needs.includes(n)));
        if (r.notResponding && !needs.includes('not_responding')) setShow112(true);
      } catch { /* suggestions are optional */ }
    }, 700);
    return () => clearTimeout(id);
  }, [note]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (n: string) => {
    const on = !needs.includes(n);
    setNeeds(on ? [...needs, n] : needs.filter((x) => x !== n));
    if (on && n === 'not_responding') setShow112(true);
  };

  async function submit() {
    if (!pin) return;
    setBusy(true); setError(null);
    try {
      const r = await call<{ ok: boolean; reportId?: string; error?: string; openReportId?: string }>(client.mutations.submitReport({ lat: pin.lat, lng: pin.lng, landmark, peopleCount: people, needs, note }));
      if (!r.ok || !r.reportId) { setError({ code: r.error ?? 'server_error', openReportId: r.openReportId }); setBusy(false); return; }
      nav(`/report/${r.reportId}`, { replace: true });
    } catch {
      setError({ code: 'network' });
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-5 space-y-5">
      <div className="rounded-[16px] bg-danger-600 text-white p-4 flex items-center gap-3">
        <p className="flex-1 font-semibold">{t('report.banner112')}</p>
        <a href="tel:112" className="btn bg-white text-danger-600 shrink-0">{t('home.call112')}</a>
      </div>
      <h1 className="text-[1.85rem] font-extrabold leading-tight">{t('report.title')}</h1>

      {phase === 'explain' && (
        <section className="rounded-[20px] border border-frost-300/30 bg-night-800/70 p-6 space-y-4">
          <svg viewBox="0 0 24 24" className="h-10 w-10 text-frost-300" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d="M12 21s-7-6-7-12a7 7 0 0 1 14 0c0 6-7 12-7 12z" /><circle cx="12" cy="9" r="2.5" /></svg>
          <h2 className="text-xl font-bold">{t('report.permTitle')}</h2>
          <p className="text-paper/80">{t('report.permBody')}</p>
          <div className="flex flex-col sm:flex-row gap-3">
            <button className="btn-primary" onClick={() => void useMyLocation()}>{t('report.useLocation')}</button>
            <button className="btn-ghost" onClick={() => { setPin({ ...DELHI_CENTER }); setLocNote(t('report.dropPinHint')); setPhase('form'); }}>{t('report.pickOnMap')}</button>
          </div>
        </section>
      )}

      {phase === 'locating' && <div className="py-10 grid place-items-center"><Spinner label={t('report.locating')} /></div>}

      {phase === 'form' && pin && (
        <>
          <section className="space-y-3">
            {locNote && <Notice tone="info">{locNote}</Notice>}
            <div className="relative">
              <label className="sr-only" htmlFor="place-search">{t('report.search')}</label>
              <input id="place-search" className="field" placeholder={t('report.search')} value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
              {hits.length > 0 && (
                <ul className="absolute z-20 mt-1 w-full rounded-xl bg-night-800 border border-white/15 overflow-hidden">
                  {hits.map((h, i) => (
                    <li key={i}><button className="w-full text-left px-4 min-h-12" onClick={() => { setPin({ lat: h.lat, lng: h.lng }); setLandmark(h.title); setLandmarkTouched(true); setQuery(''); setHits([]); }}>{h.title}</button></li>
                  ))}
                </ul>
              )}
            </div>
            <MapView className="h-72" ariaLabel={t('report.mapAria')} center={pin} zoom={15} pin={pin} onPinMove={(p) => { setPin(p); setLandmarkTouched(false); }} onMapClick={(p) => { setPin(p); setLandmarkTouched(false); }} />
            <p className="text-sm text-paper/60">{t('report.dragHint')}</p>
            <label className="block">
              <span className="block mb-1 font-semibold">{t('report.landmark')}</span>
              <input className="field" value={landmark} onChange={(e) => { setLandmark(e.target.value); setLandmarkTouched(true); }} maxLength={160} placeholder={t('report.landmarkPh')} />
            </label>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold">{t('report.people')}</h2>
            <Stepper value={people} onChange={setPeople} min={1} max={10} label={t('report.people')} />
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold">{t('report.needs')}</h2>
            <div className="flex flex-wrap gap-2">
              {NEEDS.map((n) => (
                <Chip key={n} active={needs.includes(n)} onClick={() => toggle(n)} tone={n === 'not_responding' ? 'danger' : 'ember'}>{t(`needs.${n}`)}</Chip>
              ))}
            </div>
          </section>

          <section className="space-y-2">
            <label className="block">
              <span className="block mb-1 font-semibold">{t('report.note')}</span>
              <textarea className="field min-h-24 py-3" value={note} onChange={(e) => setNote(e.target.value.slice(0, 280))} placeholder={t('report.notePh')} />
            </label>
            <div className="flex items-center justify-between gap-2">
              <MicButton onText={(x) => setNote(x.slice(0, 280))} />
              <span className="text-xs text-paper/50 tabular-nums">{note.length}/280</span>
            </div>
            {suggested.length > 0 && (
              <div className="rounded-xl border border-frost-300/30 p-3">
                <p className="text-sm text-frost-100">{t('report.suggested')}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {suggested.map((n) => (
                    <button key={n} className="min-h-12 px-4 rounded-full border border-frost-300/50 text-frost-100" onClick={() => { toggle(n); setSuggested(suggested.filter((x) => x !== n)); }}>+ {t(`needs.${n}`)}</button>
                  ))}
                </div>
              </div>
            )}
            <p className="text-sm text-paper/60">{t('report.noPhotos')}</p>
          </section>

          {error && (
            <Notice tone="error">
              {t(`report.err.${error.code}`, { defaultValue: t('report.err.server_error') })}
              {error.openReportId && <> <Link className="underline" to={`/report/${error.openReportId}`}>{t('report.seeOpen')}</Link></>}
            </Notice>
          )}
          <button className="btn-primary w-full text-lg !min-h-16" disabled={busy} onClick={() => void submit()}>{busy ? <Spinner label={t('report.sending')} /> : t('report.send')}</button>
        </>
      )}

      <AnimatePresence>
        {show112 && (
          <motion.div className="fixed inset-0 z-50 bg-danger-600 text-white p-6 flex flex-col justify-center gap-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="alertdialog" aria-modal="true" aria-labelledby="t112">
            <h2 id="t112" className="text-3xl font-extrabold leading-tight">{t('report.call112Title')}</h2>
            <p className="text-lg">{t('report.call112Body')}</p>
            <a href="tel:112" className="btn bg-white text-danger-600 text-2xl !min-h-20">{t('home.call112')}</a>
            <button className="btn border-2 border-white text-white" onClick={() => { setShow112(false); if (!needs.includes('not_responding')) setNeeds([...needs, 'not_responding']); }}>{t('report.called112Continue')}</button>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
