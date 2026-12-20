import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Phone } from 'lucide-react';
import { setLang } from '../../lib/i18n';

/** Shared frame for the three doorways: back link, language, 112, title, one-line role summary. */
export function DoorLayout({ tone, title, role, body, visual, children }: { tone: 'dark' | 'light'; title: string; role: string; body: string; visual: ReactNode; children: ReactNode }) {
  const { t, i18n } = useTranslation();
  const { search } = useLocation();
  const L = i18n.language;
  const muted = tone === 'dark' ? 'text-snow/75' : 'text-ink/70';
  const ghost = tone === 'dark' ? 'btn-ghost' : 'btn bg-white text-ink border border-ink/15 hover:border-ink/40';
  return (
    <div className="mx-auto grid max-w-[1200px] gap-8 px-4 pb-40 pt-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:items-start lg:gap-12 lg:pt-8">
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/signin${search}`} className={`${ghost} !min-h-12 !rounded-full !px-4`}><ArrowLeft className="h-5 w-5" strokeWidth={1.75} aria-hidden />{t('door.back')}</Link>
          <button type="button" className={`${ghost} !min-h-12 !rounded-full !px-4`} onClick={() => setLang(L === 'hi' ? 'en' : 'hi')} lang={L === 'hi' ? 'en' : 'hi'} aria-label={t('nav.language')}>{t('nav.langShort')}</button>
          <a href="tel:112" className="btn-danger !min-h-12 !rounded-full !px-4"><Phone className="h-4 w-4" strokeWidth={1.75} aria-hidden />112</a>
        </div>
        <div>
          <p className={`text-sm font-semibold ${tone === 'dark' ? 'text-frost-300' : 'text-ember-600'}`}>{role}</p>
          <h1 className="mt-2 text-5xl leading-[1.05] sm:text-6xl">{title}</h1>
          <p className={`mt-4 max-w-[48ch] text-lg ${muted}`}>{body}</p>
        </div>
        <div className="hidden lg:block">{visual}</div>
      </div>
      <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-20">
        {children}
        <p className={`text-sm ${muted}`}>{t('door.demo')}</p>
        <div className="mt-4 lg:hidden">{visual}</div>
      </div>
    </div>
  );
}
