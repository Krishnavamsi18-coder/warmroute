import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { speak, listen, voiceInputSupported } from '../../lib/speech';
import { quoteOfTheNight } from '../../content/quotes';
import { fmtNum } from '../../lib/format';
import { Minus, Plus, Inbox, Info, AlertTriangle, CheckCircle2 } from 'lucide-react';

export function PageTitle({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 max-w-full">
        <h1 className="break-words text-4xl leading-[1.05] sm:text-5xl">{title}</h1>
        {sub && <p className="mt-2 max-w-[60ch] text-lg text-snow/75">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

export function Stepper({ value, onChange, min = 0, max = 999, label, big = false }: { value: number; onChange: (v: number) => void; min?: number; max?: number; label: string; big?: boolean }) {
  const { t, i18n } = useTranslation();
  const size = big ? 'h-20 w-20 text-4xl' : 'h-14 w-14 text-2xl';
  return (
    <div className="flex items-center gap-4" role="group" aria-label={label}>
      <button type="button" className={`btn-ghost !p-0 ${size} rounded-full`} onClick={() => onChange(Math.max(min, value - 1))} aria-label={t('ui.decrease', { label })} disabled={value <= min}><Minus className={big ? 'h-8 w-8' : 'h-6 w-6'} strokeWidth={1.75} aria-hidden /></button>
      <m.output key={value} initial={{ scale: 0.85, opacity: 0.4 }} animate={{ scale: 1, opacity: 1 }} className={`min-w-[3ch] text-center font-display tabular-nums ${big ? 'text-6xl' : 'text-4xl'}`} aria-live="polite">
        {fmtNum(value, i18n.language)}
      </m.output>
      <button type="button" className={`btn-ghost !p-0 ${size} rounded-full`} onClick={() => onChange(Math.min(max, value + 1))} aria-label={t('ui.increase', { label })} disabled={value >= max}><Plus className={big ? 'h-8 w-8' : 'h-6 w-6'} strokeWidth={1.75} aria-hidden /></button>
    </div>
  );
}

export function Chip({ active, onClick, children, tone = 'ember' }: { active: boolean; onClick: () => void; children: ReactNode; tone?: 'ember' | 'danger' }) {
  const on = tone === 'danger' ? 'bg-danger-600 border-danger-500 text-white' : 'bg-ember-500 border-ember-500 text-night-950';
  return (
    <button type="button" aria-pressed={active} onClick={onClick}
      className={`min-h-12 px-4 rounded-full border font-semibold transition ${active ? on : 'border-white/20 text-paper hover:border-white/40'}`}>
      {children}
    </button>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex items-center justify-between gap-4 min-h-14 cursor-pointer">
      <span>
        <span className="block font-semibold">{label}</span>
        {hint && <span className="block text-sm text-paper/60">{hint}</span>}
      </span>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
        className={`relative h-8 w-14 shrink-0 rounded-full transition ${checked ? 'bg-ok-500' : 'bg-night-600'}`}>
        <span className={`absolute top-1 h-6 w-6 rounded-full bg-white transition-all ${checked ? 'left-7' : 'left-1'}`} />
      </button>
    </label>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton rounded-sm ${className}`} aria-hidden />;
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-md border border-dashed border-white/15 p-8 text-center">
      <Inbox className="mb-4 h-8 w-8 text-snow/40" strokeWidth={1.5} aria-hidden />
      <p className="font-semibold text-snow">{title}</p>
      {body && <p className="mt-1 text-paper/65">{body}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'error' | 'ok'; children: ReactNode }) {
  const map = {
    info: 'border-frost-300/40 bg-frost-300/10 text-frost-100',
    warn: 'border-ember-500/50 bg-ember-500/10 text-amber-100',
    error: 'border-danger-500/50 bg-danger-500/10 text-red-100',
    ok: 'border-ok-500/50 bg-ok-500/10 text-green-100',
  } as const;
  const Icon = { info: Info, warn: AlertTriangle, error: AlertTriangle, ok: CheckCircle2 }[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`flex gap-4 rounded-md border px-4 py-4 ${map[tone]}`}>
      <Icon className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Circular countdown ring (offers, holds). */
export function Ring({ seconds, total, size = 120, children }: { seconds: number; total: number; size?: number; children?: ReactNode }) {
  const r = size / 2 - 8;
  const c = 2 * Math.PI * r;
  const frac = Math.max(0, Math.min(1, seconds / total));
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,.12)" strokeWidth="8" fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={frac > 0.3 ? '#FF8A3D' : '#E5484D'} strokeWidth="8" fill="none" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - frac)} style={{ transition: 'stroke-dashoffset 1s linear' }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

export function useCountdown(until?: string | null) {
  const [left, setLeft] = useState(() => (until ? Math.max(0, Math.round((new Date(until).getTime() - Date.now()) / 1000)) : 0));
  useEffect(() => {
    if (!until) return;
    const tick = () => setLeft(Math.max(0, Math.round((new Date(until).getTime() - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [until]);
  return left;
}

/** Polly read-aloud button. */
export function ReadAloud({ text, lang, label, className = '' }: { text: string; lang?: 'en' | 'hi'; label?: string; className?: string }) {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState(false);
  const l = lang ?? (i18n.language === 'hi' ? 'hi' : 'en');
  return (
    <button type="button" className={`btn-ghost !min-h-12 !px-4 text-sm ${className}`} disabled={busy}
      onClick={async () => { setBusy(true); await speak(text, l); setBusy(false); }} aria-label={label ?? t('ui.readAloud')}>
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 5 6 9H3v6h3l5 4V5Z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /></svg>
      <span>{label ?? t('ui.readAloud')}</span>
    </button>
  );
}

/** Web Speech voice input (hi-IN / en-IN) with a typed fallback hint when unsupported. */
export function MicButton({ onText, maxMs = 15000 }: { onText: (text: string) => void; maxMs?: number }) {
  const { t, i18n } = useTranslation();
  const [on, setOn] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const stop = useRef<null | (() => void)>(null);
  if (!voiceInputSupported()) return <p className="text-sm text-paper/60">{t('ui.voiceUnsupported')}</p>;
  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-pressed={on} className={`btn ${on ? 'bg-danger-600 text-white' : 'btn-ghost'}`}
        onClick={() => {
          if (on) { stop.current?.(); setOn(false); return; }
          setErr(null); setOn(true);
          stop.current = listen(i18n.language === 'hi' ? 'hi' : 'en', (text) => onText(text), (e) => { setOn(false); if (e && e !== 'aborted' && e !== 'no-speech') setErr(e); }, maxMs);
        }}>
        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
        {on ? t('ui.stopListening') : t('ui.speak')}
      </button>
      {on && <span className="text-sm text-ember-400 animate-pulse">{t('ui.listening')}</span>}
      {err && <span className="text-sm text-red-200">{t('ui.voiceError')}</span>}
    </div>
  );
}

/** Quote of the night — the one serif moment in the interface. */
export function QuoteCard({ seed, tempC, compact = false }: { seed?: number | null; tempC?: number | null; compact?: boolean }) {
  const { t, i18n } = useTranslation();
  const q = quoteOfTheNight(seed);
  const hi = i18n.language === 'hi';
  return (
    <figure className={`relative overflow-hidden rounded-md border border-ember-500/25 bg-[radial-gradient(120%_120%_at_0%_0%,rgba(249,115,22,.18),transparent_55%),linear-gradient(180deg,#0F1B33,#0E182D)] ${compact ? 'p-6' : 'p-6 sm:p-8'}`}>
      <p className="text-sm text-ember-400 font-semibold">{t('quote.title')}{tempC != null ? ` · ${fmtNum(tempC, i18n.language, 1)} °C` : ''}</p>
      <blockquote className={`mt-4 font-quote text-paper ${compact ? 'text-xl' : 'text-2xl sm:text-[1.75rem]'} leading-snug`}>
        “{hi ? q.hi : q.en}”
      </blockquote>
      <figcaption className="mt-4 text-paper/60">{hi ? q.byHi : q.byEn}</figcaption>
    </figure>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <m.div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <m.div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
            initial={reduce ? false : { y: 40 }} animate={{ y: 0 }} exit={{ y: 40 }}
            className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-md sm:rounded-md bg-night-800 border border-white/10 p-6">
            <div className="flex items-start justify-between gap-4 mb-4">
              <h2 className="text-xl font-bold">{title}</h2>
              <CloseButton onClick={onClose} />
            </div>
            {children}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
}

export function CloseButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <button type="button" onClick={onClick} className="btn-ghost !min-h-12 !w-12 !p-0 rounded-full" aria-label={t('common.close')}>
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
    </button>
  );
}

export function Stat({ label, value, tone = 'paper', hint }: { label: string; value: ReactNode; tone?: 'paper' | 'ember' | 'frost' | 'ok' | 'danger'; hint?: string }) {
  const color = { paper: 'text-paper', ember: 'text-ember-400', frost: 'text-frost-300', ok: 'text-ok-500', danger: 'text-danger-500' }[tone];
  return (
    <div className="rounded-md bg-night-800/70 border border-white/8 px-4 py-4">
      <div className={`font-display text-3xl tabular-nums ${color}`}>{value}</div>
      <div className="text-sm text-paper/70">{label}</div>
      {hint && <div className="text-xs text-paper/50 mt-1">{hint}</div>}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-2 text-paper/70" role="status">
      <span className="h-4 w-4 rounded-full border-2 border-ember-500 border-t-transparent animate-spin" aria-hidden />
      {label ?? t('common.loading')}
    </span>
  );
}

export { Button, ButtonLink } from './Button';
export { LinkArrow } from './LinkArrow';
export { Section } from './Section';
export { Badge } from './Badge';
export { Grain } from './Grain';
export { SplitText } from './SplitText';
export { Counter } from './Counter';
export { ToastProvider, useToast } from './Toast';
/** Modal is the Sheet: bottom sheet on phones, centred dialog on larger screens. */
export { Sheet as Modal };
