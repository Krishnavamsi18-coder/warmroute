import { lazy, Suspense, useEffect, useState } from 'react';
const HelperChat = lazy(() => import('../features/pages/HelperChat').then((m) => ({ default: m.HelperChat })));
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { setLang } from '../lib/i18n';
import { client } from '../lib/amplify';
import { useSession, type Role } from '../app/session';
import { Logo } from './Logo';
import { Sheet } from './ui';
import { relMinutes } from '../lib/format';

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
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0" /></svg>
        {unread > 0 && <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-ember-500 text-night-950 text-xs font-bold grid place-items-center">{unread}</span>}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('notifications.title')}>
        {notes.length === 0 && <p className="text-paper/70">{t('notifications.empty')}</p>}
        <ul className="space-y-2">
          {notes.slice(0, 30).map((n) => (
            <li key={n.id}>
              <button className={`w-full text-left rounded-xl p-3 border ${n.read ? 'border-white/5 bg-night-900/40' : 'border-ember-500/40 bg-ember-500/5'}`}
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
          <button className="btn-ghost w-full mt-3" onClick={() => notes.filter((n) => !n.read).forEach((n) => void client.models.Notification.update({ id: n.id, read: true }))}>
            {t('notifications.markAll')}
          </button>
        )}
      </Sheet>
    </>
  );
}

export function Header() {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const roles = s.groups;
  return (
    <header className="sticky top-0 z-30 bg-night-900/85 backdrop-blur border-b border-white/5">
      <div className="mx-auto max-w-6xl flex items-center gap-2 px-3 sm:px-4 h-16">
        <Link to={s.signedIn ? '/home' : '/'} className="flex items-center gap-2 min-h-12 mr-auto" aria-label={t('nav.homeAria')}>
          <Logo className="h-9 w-9" />
          <span className="font-extrabold tracking-tight text-lg hidden xs:inline sm:inline">{t('app.name')}</span>
        </Link>
        <nav className="hidden md:flex items-center gap-1 mr-2" aria-label={t('nav.main')}>
          <NavLink to="/live" className={({ isActive }) => `px-3 min-h-12 grid place-items-center rounded-xl ${isActive ? 'text-ember-400' : 'text-paper/80 hover:text-paper'}`}>{t('nav.live')}</NavLink>
          {s.signedIn && <NavLink to="/community" className={({ isActive }) => `px-3 min-h-12 grid place-items-center rounded-xl ${isActive ? 'text-ember-400' : 'text-paper/80 hover:text-paper'}`}>{t('nav.community')}</NavLink>}
          <NavLink to="/promises" className={({ isActive }) => `px-3 min-h-12 grid place-items-center rounded-xl ${isActive ? 'text-ember-400' : 'text-paper/80 hover:text-paper'}`}>{t('nav.promises')}</NavLink>
        </nav>
        {s.signedIn && roles.length > 1 && (
          <label className="flex items-center">
            <span className="sr-only">{t('nav.role')}</span>
            <select className="min-h-12 max-w-[9.5rem] rounded-xl bg-night-800 border border-white/15 px-2 text-paper text-sm" value={s.activeRole} onChange={(e) => s.setActiveRole(e.target.value as Role)}>
              {roles.map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}
            </select>
          </label>
        )}
        {s.signedIn && s.profile && <Suspense fallback={null}><HelperChat inHeader /></Suspense>}
        {s.signedIn && <Bell />}
        <button className="btn-ghost !px-3 !min-h-12 text-sm" onClick={() => setLang(i18n.language === 'hi' ? 'en' : 'hi')} aria-label={t('nav.language')} lang={i18n.language === 'hi' ? 'en' : 'hi'}>
          {t('lang.switchTo')}
        </button>
        {!s.signedIn && <Link to="/signin" className="btn-primary !min-h-12 text-sm">{t('auth.signIn')}</Link>}
      </div>
    </header>
  );
}

const NAV: Record<Role, { to: string; key: string; icon: string }[]> = {
  CITIZEN: [
    { to: '/home', key: 'home', icon: 'M3 11 12 4l9 7v9h-6v-6H9v6H3z' },
    { to: '/report', key: 'report', icon: 'M12 3c-1 3-5 5-5 10a5 5 0 0 0 10 0c0-5-4-7-5-10z' },
    { to: '/live', key: 'live', icon: 'M12 21s-7-6-7-12a7 7 0 0 1 14 0c0 6-7 12-7 12zM12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4' },
    { to: '/sky', key: 'sky', icon: 'M12 3l2.2 5.6L20 9l-4.5 3.8L17 19l-5-3.2L7 19l1.5-6.2L4 9l5.8-.4z' },
    { to: '/me', key: 'me', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6' },
  ],
  OFFICER: [
    { to: '/officer', key: 'duty', icon: 'M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z' },
    { to: '/survey', key: 'survey', icon: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01' },
    { to: '/live', key: 'live', icon: 'M12 21s-7-6-7-12a7 7 0 0 1 14 0c0 6-7 12-7 12zM12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4' },
    { to: '/sky', key: 'sky', icon: 'M12 3l2.2 5.6L20 9l-4.5 3.8L17 19l-5-3.2L7 19l1.5-6.2L4 9l5.8-.4z' },
    { to: '/me', key: 'me', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6' },
  ],
  SHELTER_MANAGER: [
    { to: '/manager', key: 'shelter', icon: 'M3 11 12 4l9 7v9h-6v-6H9v6H3z' },
    { to: '/live', key: 'live', icon: 'M12 21s-7-6-7-12a7 7 0 0 1 14 0c0 6-7 12-7 12zM12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4' },
    { to: '/community', key: 'community', icon: 'M4 5h16v10H8l-4 4z' },
    { to: '/me', key: 'me', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6' },
  ],
  DONOR: [
    { to: '/donate', key: 'donate', icon: 'M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11z' },
    { to: '/live', key: 'live', icon: 'M12 21s-7-6-7-12a7 7 0 0 1 14 0c0 6-7 12-7 12zM12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4' },
    { to: '/community', key: 'community', icon: 'M4 5h16v10H8l-4 4z' },
    { to: '/me', key: 'me', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6' },
  ],
  AUTHORITY: [
    { to: '/authority', key: 'reports', icon: 'M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h4' },
    { to: '/insights', key: 'insights', icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
    { to: '/live', key: 'live', icon: 'M12 21s-7-6-7-12a7 7 0 0 1 14 0c0 6-7 12-7 12zM12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4' },
    { to: '/me', key: 'me', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6' },
  ],
  ADMIN: [
    { to: '/admin', key: 'admin', icon: 'M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z' },
    { to: '/insights', key: 'insights', icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
    { to: '/authority', key: 'reports', icon: 'M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h4' },
    { to: '/live', key: 'live', icon: 'M12 21s-7-6-7-12a7 7 0 0 1 14 0c0 6-7 12-7 12zM12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4' },
    { to: '/me', key: 'me', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6' },
  ],
};

export function BottomNav() {
  const { t } = useTranslation();
  const s = useSession();
  if (!s.signedIn || !s.profile) return null;
  const items = NAV[s.activeRole] ?? NAV.CITIZEN;
  return (
    <nav className="fixed bottom-0 inset-x-0 z-30 bg-night-950/95 backdrop-blur border-t border-white/8 pb-[env(safe-area-inset-bottom)]" aria-label={t('nav.main')}>
      <ul className="mx-auto max-w-xl flex">
        {items.map((it) => (
          <li key={it.to} className="flex-1">
            <NavLink to={it.to} className={({ isActive }) => `flex flex-col items-center justify-center gap-0.5 min-h-16 text-xs ${isActive ? 'text-ember-400' : 'text-paper/70'}`}>
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden><path d={it.icon} /></svg>
              <span>{t(`nav.tabs.${it.key}`)}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
