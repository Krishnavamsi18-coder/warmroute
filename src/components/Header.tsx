import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { setLang } from '../lib/i18n';
import { useSession, type Role } from '../app/session';
import { Logo } from './Logo';

export function Header() {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const switchable = s.groups.filter((g) => g !== 'CITIZEN' || s.groups.length > 1);

  return (
    <header className="sticky top-0 z-30 bg-night-900/85 backdrop-blur border-b border-white/5">
      <div className="mx-auto max-w-5xl flex items-center gap-2 px-4 h-16">
        <Link to={s.signedIn ? '/home' : '/'} className="flex items-center gap-2 min-h-12 mr-auto" aria-label={t('app.name')}>
          <Logo className="h-9 w-9" />
          <span className="font-extrabold tracking-tight text-lg">{t('app.name')}</span>
        </Link>

        {s.signedIn && switchable.length > 1 && (
          <label className="flex items-center gap-1 text-sm">
            <span className="sr-only">{t('nav.role')}</span>
            <select
              className="min-h-12 rounded-xl bg-night-800 border border-white/15 px-3 text-slate-100"
              value={s.activeRole}
              onChange={(e) => s.setActiveRole(e.target.value as Role)}
            >
              {switchable.map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}
            </select>
          </label>
        )}

        <button
          className="btn-ghost !px-3 text-sm"
          onClick={() => setLang(i18n.language === 'hi' ? 'en' : 'hi')}
          aria-label={t('nav.language')}
        >
          {t('lang.switchTo')}
        </button>

        {s.signedIn && (
          <button className="btn-ghost !px-3 text-sm" onClick={() => void s.signOut()}>{t('auth.signOut')}</button>
        )}
      </div>
    </header>
  );
}
