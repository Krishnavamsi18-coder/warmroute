import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { client, call } from '../lib/api';
import { getPosition } from '../lib/geolocation';
import { Sheet, Notice } from './ui';

const HOLD_MS = 1500;
const DIALS = [
  { n: '112', key: 'emergency' },
  { n: '102', key: 'ambulance' },
  { n: '1098', key: 'childline' },
  { n: '181', key: 'women' },
] as const;

/** Floating SOS: long-press 1.5 s → 112 dialer + alert control room, emergency contacts and nearby officers. */
export function SosButton() {
  const { t } = useTranslation();
  const [progress, setProgress] = useState(0);
  const [open, setOpen] = useState(false);
  const [sosId, setSosId] = useState<string | null>(null);
  const [result, setResult] = useState<{ controlRoomAlerted?: boolean; contactsEmailed?: number; contactsFailed?: number; officersAlerted?: number } | null>(null);
  const [error, setError] = useState(false);
  const timer = useRef<number | null>(null);
  const start = useRef(0);

  const fire = async () => {
    setOpen(true);
    setError(false);
    setResult(null);
    window.location.href = 'tel:112';
    const pos = await getPosition(6000);
    try {
      const r = await call<{ ok: boolean; sosId?: string }>(client.mutations.triggerSos(pos.ok ? { lat: pos.lat, lng: pos.lng } : {}));
      if (!r.ok) throw new Error('sos');
      setSosId(r.sosId ?? null);
      setResult(r as never);
    } catch {
      setError(true);
    }
  };

  const begin = () => {
    start.current = performance.now();
    const step = () => {
      const p = Math.min(1, (performance.now() - start.current) / HOLD_MS);
      setProgress(p);
      if (p >= 1) { end(); void fire(); return; }
      timer.current = requestAnimationFrame(step);
    };
    timer.current = requestAnimationFrame(step);
  };
  const end = () => {
    if (timer.current) cancelAnimationFrame(timer.current);
    timer.current = null;
    setProgress(0);
  };

  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <>
      <button
        type="button"
        className="fixed z-40 right-3 bottom-[5.5rem] sm:bottom-6 h-16 w-16 sm:h-[72px] sm:w-[72px] rounded-full bg-danger-600 text-white font-extrabold shadow-[0_0_30px_rgba(239,68,68,.5)] select-none touch-none"
        aria-label={t('sos.button')}
        onPointerDown={begin} onPointerUp={end} onPointerLeave={end} onPointerCancel={end}
        onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !timer.current) begin(); }}
        onKeyUp={end}
        onContextMenu={(e) => e.preventDefault()}
      >
        <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 72 72" aria-hidden>
          <circle cx="36" cy="36" r={r} stroke="rgba(255,255,255,.95)" strokeWidth="5" fill="none" strokeDasharray={c} strokeDashoffset={c * (1 - progress)} />
        </svg>
        <span className="relative text-lg">SOS</span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('sos.title')}>
        <div className="space-y-4">
          <a href="tel:112" className="btn-danger w-full text-xl !min-h-16">{t('sos.call112')}</a>
          {!result && !error && <Notice tone="warn">{t('sos.sending')}</Notice>}
          {error && <Notice tone="error">{t('sos.failed')}</Notice>}
          {result && (
            <Notice tone="ok">
              <p className="font-semibold">{t('sos.alerted')}</p>
              <ul className="mt-1 text-sm list-disc pl-5">
                <li>{result.controlRoomAlerted ? t('sos.controlRoomOk') : t('sos.controlRoomFail')}</li>
                <li>{t('sos.contacts', { sent: result.contactsEmailed ?? 0 })}{(result.contactsFailed ?? 0) > 0 ? ` ${t('sos.contactsSandbox', { n: result.contactsFailed })}` : ''}</li>
                <li>{t('sos.officers', { n: result.officersAlerted ?? 0 })}</li>
              </ul>
            </Notice>
          )}
          <div className="grid grid-cols-2 gap-2">
            {DIALS.map((d) => (
              <a key={d.n} href={`tel:${d.n}`} className="btn-ghost flex-col !items-start !py-3">
                <span className="text-xl font-extrabold">{d.n}</span>
                <span className="text-sm text-paper/70">{t(`sos.dial.${d.key}`)}</span>
              </a>
            ))}
          </div>
          {sosId && (
            <button className="btn-ghost w-full" onClick={async () => { await call(client.mutations.updateSos({ sosId, action: 'CANCEL' })).catch(() => null); setOpen(false); setSosId(null); }}>
              {t('sos.safeNow')}
            </button>
          )}
        </div>
      </Sheet>
    </>
  );
}
