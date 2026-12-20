import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Bell as BellIcon, Menu as MenuIcon, Home as HomeIcon, Flame, MapPin, Star, User, ShieldCheck, ClipboardList, Building2, MessagesSquare, HeartHandshake, FileText, BarChart3, type LucideIcon } from 'lucide-react';
const HelperChat = lazy(() => import('../features/pages/HelperChat').then((m) => ({ default: m.HelperChat })));
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { setLang } from '../lib/i18n';
import { client } from '../lib/amplify';
import { useSession, type Role } from '../app/session';
import { Logo } from './Logo';
import { Sheet } from './ui';
import { relMinutes } from '../lib/format';
import { usePublicStats } from '../app/usePublicStats';
import { FullMenu } from './shell/FullMenu';

type Note = { id: string; titleEn?: string | null; titleHi?: string | null; bodyEn?: string | null; bodyHi?: string | null; link?: string | null; read?: boolean | null; createdAt?: string | null };

function Bell() {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const nav = useNavigate();
  const [notes, setNotes] = useState<Note[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!s.userId) return;
    const sub = client.models.Notification.observeQuery({ filter: { owner: { eq: s.userId } } }).subscribe({
      next: ({ items }) => {
        const sorted = [...items].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
        setNotes((prev) => {
          const fresh = sorted.filter((n) => !n.read && !prev.some((p) => p.id === n.id) && Date.now() - new Date(n.createdAt ?? 0).getTime() < 60_000);
          if (prev.length && fresh.length && 'Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
            for (const f of fresh) new Notification(i18n.language === 'hi' ? f.titleHi ?? '' : f.titleEn ?? '', { body: i18n.language === 'hi' ? f.bodyHi ?? '' : f.bodyEn ?? '', icon: '/icons/icon-192.png' });
          }
          return sorted;
        });
      },
      error: () => undefined,
    });
    return () => sub.unsubscribe();
  }, [s.userId, i18n.language]);
  const unread = notes.filter((n) => !n.read).length;
  const hi = i18n.language === 'hi';
  return (
    <>
      <button className="btn-ghost relative !min-h-12 !w-12 !p-0 rounded-full" aria-label={t('notifications.open', { n: unread })} onClick={() => {
        setOpen(true);
        if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
      }}>
        <BellIcon className="h-5 w-5" strokeWidth={1.75} aria-hidden />
        {unread > 0 && <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-ember-500 text-ink text-xs font-semibold grid place-items-center">{unread}</span>}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('notifications.title')}>
        {notes.length === 0 && <p className="text-paper/70">{t('notifications.empty')}</p>}
        <ul className="space-y-2">
          {notes.slice(0, 30).map((n) => (
            <li key={n.id}>
              <button className={`w-full text-left rounded-sm p-4 border ${n.read ? 'border-white/5 bg-night-900/40' : 'border-ember-500/40 bg-ember-500/5'}`}
                onClick={async () => {
                  await client.models.Notification.update({ id: n.id, read: true });
                  setOpen(false);
                  if (n.link) nav(n.link);
                }}>
                <span className="block font-semibold">{hi ? n.titleHi : n.titleEn}</span>
                <span className="block text-sm text-paper/75">{hi ? n.bodyHi : n.bodyEn}</span>
                <span className="block text-xs text-paper/50 mt-1">{relMinutes(n.createdAt ?? null, i18n.language)}</span>
              </button>
            </li>
          ))}
        </ul>
        {unread > 0 && (
          <button className="btn-ghost w-full mt-4" onClick={() => notes.filter((n) => !n.read).forEach((n) => void client.models.Notification.update({ id: n.id, read: true }))}>
            {t('notifications.markAll')}
          </button>
        )}
      </Sheet>
    </>
  );
}

const TOP_NAV = [
  { to: '/report', key: 'nav.report' },
  { to: '/live', key: 'nav.live', live: true },
  { to: '/quest', key: 'nav.quest' },
  { to: '/saath', key: 'nav.saath' },
  { to: '/donate', key: 'nav.donate' },
];

/** Pulses once when a live number really changes (not on first load). */
function useLivePulse() {
  const { version } = usePublicStats();
  const [pulse, setPulse] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (!version) return;
    if (first.current) { first.current = false; return; }
    setPulse(true);
    const id = setTimeout(() => setPulse(false), 2400);
    return () => clearTimeout(id);
  }, [version]);
  return pulse;
}

export function Header() {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const [collapsed, setCollapsed] = useState(false);
  const [menu, setMenu] = useState(false);
  const pulse = useLivePulse();
  const loc = useLocation();
  const closeMenu = useCallback(() => setMenu(false), []);
  useEffect(() => {
    let raf = 0;
    const onScroll = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setCollapsed(window.scrollY > 80)); };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, []);
  useEffect(() => setMenu(false), [loc.pathname]);
  const L = i18n.language;
  return (
    <>
      <header className="sticky top-0 z-40 border-b border-white/6 bg-night-900">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-2 px-2 min-[400px]:px-4 sm:px-6">
          <Link to={s.signedIn ? '/home' : '/'} className="mr-auto flex min-h-12 items-center gap-2" aria-label={t('nav.homeAria')}>
            <Logo className="h-8 w-8" />
            <span className="hidden font-display text-lg min-[420px]:inline">{t('app.name')}</span>
          </Link>
          <nav className={`header-nav hidden items-center gap-1 xl:flex ${collapsed ? 'is-collapsed' : ''}`} aria-label={t('nav.main')} aria-hidden={collapsed || undefined}>
            {TOP_NAV.map((it) => (
              <NavLink key={it.to} to={it.to} tabIndex={collapsed ? -1 : undefined}
                className={({ isActive }) => `group relative grid min-h-12 place-items-center px-4 ${isActive ? 'text-ember-400' : 'text-snow/80 hover:text-snow'}`}>
                <span className="roll relative inline-block overflow-hidden">
                  <span className="roll-a block">{t(it.key)}</span>
                  <span className="roll-b absolute inset-0 block" aria-hidden>{t(it.key)}</span>
                </span>
                {it.live && <span className={`live-dot absolute right-1 top-3 h-2 w-2 rounded-full bg-jade-500 ${pulse ? 'is-pulsing' : ''}`} aria-hidden />}
              </NavLink>
            ))}
          </nav>
          <span className="sr-only" aria-live="polite">{pulse ? t('nav.liveUpdated') : ''}</span>
          <div className="ml-auto flex items-center gap-2">
            <div className={`header-extra hidden items-center gap-2 sm:flex ${collapsed ? 'is-collapsed' : ''}`} aria-hidden={collapsed || undefined}>
              <button type="button" tabIndex={collapsed ? -1 : undefined} className="btn-ghost !min-h-12 !rounded-full !px-4 text-sm" onClick={() => setLang(L === 'hi' ? 'en' : 'hi')} aria-label={t('nav.language')} lang={L === 'hi' ? 'en' : 'hi'}>
                {t('nav.langShort')}
              </button>
              {!s.signedIn && <Link to="/signin" tabIndex={collapsed ? -1 : undefined} className="grid min-h-12 place-items-center px-2 font-semibold text-snow/85 hover:text-snow">{t('auth.signIn')}</Link>}
            </div>
            <Suspense fallback={null}><HelperChat inHeader /></Suspense>
            {s.signedIn && <Bell />}
            <Link to="/report" className="btn-primary !min-h-12 !rounded-full !px-4 text-sm sm:!px-6">{t('nav.report')}</Link>
            <button type="button" className={`btn-ghost !min-h-12 !rounded-full !px-4 text-sm ${collapsed ? '' : 'xl:hidden'}`} aria-expanded={menu} aria-controls="site-menu" aria-label={t('nav.menu')} onClick={() => setMenu(true)}>
              <MenuIcon className="h-5 w-5" strokeWidth={1.75} aria-hidden /> <span className="hidden sm:inline">{t('nav.menu')}</span>
            </button>
          </div>
        </div>
      </header>
      <FullMenu open={menu} onClose={closeMenu} />
    </>
  );
}

const NAV: Record<Role, { to: string; key: string; icon: LucideIcon }[]> = {
  CITIZEN: [
    { to: '/home', key: 'home', icon: HomeIcon },
    { to: '/report', key: 'report', icon: Flame },
    { to: '/live', key: 'live', icon: MapPin },
    { to: '/quest', key: 'sky', icon: Star },
    { to: '/me', key: 'me', icon: User },
  ],
  OFFICER: [
    { to: '/officer', key: 'duty', icon: ShieldCheck },
    { to: '/survey', key: 'survey', icon: ClipboardList },
    { to: '/live', key: 'live', icon: MapPin },
    { to: '/quest', key: 'sky', icon: Star },
    { to: '/me', key: 'me', icon: User },
  ],
  SHELTER_MANAGER: [
    { to: '/manager', key: 'shelter', icon: Building2 },
    { to: '/live', key: 'live', icon: MapPin },
    { to: '/saath', key: 'community', icon: MessagesSquare },
    { to: '/me', key: 'me', icon: User },
  ],
  DONOR: [
    { to: '/donate', key: 'donate', icon: HeartHandshake },
    { to: '/live', key: 'live', icon: MapPin },
    { to: '/saath', key: 'community', icon: MessagesSquare },
    { to: '/me', key: 'me', icon: User },
  ],
  AUTHORITY: [
    { to: '/authority', key: 'reports', icon: FileText },
    { to: '/insights', key: 'insights', icon: BarChart3 },
    { to: '/live', key: 'live', icon: MapPin },
    { to: '/me', key: 'me', icon: User },
  ],
  ADMIN: [
    { to: '/admin', key: 'admin', icon: ShieldCheck },
    { to: '/insights', key: 'insights', icon: BarChart3 },
    { to: '/authority', key: 'reports', icon: FileText },
    { to: '/live', key: 'live', icon: MapPin },
    { to: '/me', key: 'me', icon: User },
  ],
};

export function BottomNav() {
  const { t } = useTranslation();
  const s = useSession();
  if (!s.signedIn || !s.profile) return null;
  const items = NAV[s.activeRole] ?? NAV.CITIZEN;
  return (
    <nav className="fixed bottom-0 inset-x-0 z-30 bg-night-900 border-t border-white/8 pb-[env(safe-area-inset-bottom)]" aria-label={t('nav.main')}>
      <ul className="mx-auto max-w-xl flex">
        {items.map((it) => (
          <li key={it.to} className="flex-1">
            <NavLink to={it.to} className={({ isActive }) => `flex flex-col items-center justify-center gap-1 min-h-16 text-xs ${isActive ? 'text-ember-400' : 'text-paper/70'}`}>
              <it.icon className="h-6 w-6" strokeWidth={1.75} aria-hidden />
              <span>{t(`nav.tabs.${it.key}`)}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
