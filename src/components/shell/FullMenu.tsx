import { useEffect, useRef, useState } from 'react';
import { lockScroll } from '../../lib/smoothScroll';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Play, X, LogOut } from 'lucide-react';
import { useSession, type Role } from '../../app/session';
import { usePublicStats } from '../../app/usePublicStats';
import { setLang } from '../../lib/i18n';
import { fmtNum } from '../../lib/format';
import { Grain } from '../ui/Grain';

const ITEMS = [
  { to: '/report', key: 'nav.report' },
  { to: '/live', key: 'nav.live' },
  { to: '/quest', key: 'nav.quest' },
  { to: '/saath', key: 'nav.saath' },
  { to: '/donate', key: 'nav.donate' },
  { to: '/promises', key: 'nav.promises' },
];

/** Full-screen menu: clip-path reveal from the top, focus trapped, Esc closes, links close it. */
export function FullMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const nav = useNavigate();
  const { stats } = usePublicStats();
  const ref = useRef<HTMLDivElement>(null);
  const L = i18n.language;
  // Stay mounted through the closing animation; reveal one frame after mounting so it animates in.
  const [render, setRender] = useState(open);
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (open) {
      setRender(true);
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setRevealed(true)));
      return () => cancelAnimationFrame(id);
    }
    setRevealed(false);
    const id = window.setTimeout(() => setRender(false), 1150);
    return () => clearTimeout(id);
  }, [open]);

  useEffect(() => {
    if (!open || !render) return;
    const prev = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden'; lockScroll(true);
    const first = ref.current?.querySelector<HTMLElement>('a, button');
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key !== 'Tab' || !ref.current) return;
      const els = Array.from(ref.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), select'));
      const a = els[0], b = els[els.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); b.focus(); }
      else if (!e.shiftKey && document.activeElement === b) { e.preventDefault(); a.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; lockScroll(false); prev?.focus(); };
  }, [open, render, onClose]);

  if (!render) return null;
  const go = (to: string) => { onClose(); nav(to); };
  const temp = stats?.nightMinTempC;

  return (
    <div ref={ref} id="site-menu" role="dialog" aria-modal="true" aria-label={t('menu.title')} data-lenis-prevent className="menu-reveal fixed inset-0 z-50 overflow-y-auto bg-night-900 text-snow" data-open={revealed || undefined}>
      <Grain />
      <div className="relative mx-auto flex min-h-full max-w-[1200px] flex-col px-4 pb-8 sm:px-6">
        <div className="flex h-16 items-center justify-between">
          <button type="button" className="btn-ghost !min-h-12 !rounded-full !px-4" onClick={() => setLang(L === 'hi' ? 'en' : 'hi')} lang={L === 'hi' ? 'en' : 'hi'} aria-label={t('nav.language')}>
            {t('nav.langShort')}
          </button>
          <button type="button" className="btn-ghost !min-h-12 !rounded-full" onClick={onClose}>
            <X className="h-5 w-5" strokeWidth={1.75} aria-hidden /> {t('nav.closeMenu')}
          </button>
        </div>

        <div className="grid flex-1 gap-12 py-8 lg:grid-cols-[1.5fr_1fr] lg:items-center">
          <nav aria-label={t('nav.main')}>
            <ol className="space-y-2">
              {ITEMS.map((it, i) => (
                <li key={it.to} className="menu-item" style={{ transitionDelay: revealed ? `${450 + i * 110}ms` : '0ms' }}>
                  <Link to={it.to} onClick={(e) => { e.preventDefault(); go(it.to); }} className="group flex items-baseline gap-4 py-1">
                    <span className="w-8 text-sm tabular-nums text-frost-300">{String(i + 1).padStart(2, '0')}</span>
                    <span className="roll relative inline-block overflow-hidden font-display text-4xl leading-[1.15] sm:text-6xl">
                      <span className="roll-a block">{t(it.key)}</span>
                      <span className="roll-b absolute inset-0 block text-ember-500" aria-hidden>{t(it.key)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </nav>

          <aside className="rounded-md border border-white/10 bg-night-700 p-6" aria-labelledby="menu-tonight">
            <h2 id="menu-tonight" className="text-xl">{t('menu.tonight')}</h2>
            <dl className="mt-6 grid grid-cols-2 gap-6" aria-live="polite">
              <div className="col-span-2">
                <dd className="font-display text-6xl tabular-nums text-ember-500">{stats ? fmtNum(stats.bedsFree, L) : '—'}</dd>
                <dt className="text-snow/75">{t('menu.bedsFree')}</dt>
              </div>
              <div>
                <dd className="font-display text-3xl tabular-nums">{stats ? fmtNum(stats.officersOnDuty, L) : '—'}</dd>
                <dt className="text-sm text-snow/75">{t('menu.officers')}</dt>
              </div>
              <div>
                <dd className="font-display text-3xl tabular-nums">{stats ? fmtNum(stats.peopleHelpedTonight ?? 0, L) : '—'}</dd>
                <dt className="text-sm text-snow/75">{t('menu.helpedTonight')}</dt>
              </div>
              <div className="col-span-2">
                <dd className="font-display text-3xl tabular-nums text-frost-300">{temp != null ? `${fmtNum(temp, L, 1)} °C` : '—'}</dd>
                <dt className="text-sm text-snow/75">{t('menu.temp')}</dt>
              </div>
            </dl>
            <p className="mt-6 text-sm text-snow/60">{t('menu.simulated')}</p>
          </aside>
        </div>

        <div className="flex flex-col gap-4 border-t border-white/10 pt-6 sm:flex-row sm:items-center">
          <button type="button" className="btn-ghost !rounded-full !bg-transparent" onClick={() => { onClose(); nav('/#story-film'); window.dispatchEvent(new CustomEvent('warmroute:play-story')); }}>
            <Play className="h-5 w-5" strokeWidth={1.75} aria-hidden /> {t('menu.playStory')}
          </button>
          <button type="button" className="btn-primary !rounded-full" onClick={() => go('/report')}>{t('menu.reportSomeone')}</button>
          <div className="flex items-center gap-4 sm:ml-auto">
            {s.signedIn && s.groups.length > 1 && (
              <label className="flex items-center gap-2 text-sm text-snow/75">
                {t('menu.role')}
                <select className="field !min-h-12 !w-auto" value={s.activeRole} onChange={(e) => s.setActiveRole(e.target.value as Role)}>
                  {s.groups.map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}
                </select>
              </label>
            )}
            {s.signedIn
              ? <button type="button" className="btn-ghost !rounded-full" onClick={() => { onClose(); void s.signOut(); }}><LogOut className="h-5 w-5" strokeWidth={1.75} aria-hidden />{t('auth.signOut')}</button>
              : <button type="button" className="btn-ghost !rounded-full" onClick={() => go('/signin')}>{t('auth.signIn')}</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
