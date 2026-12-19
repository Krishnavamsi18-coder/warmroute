import { intlLocale } from './i18n';

export const fmtNum = (n: number | null | undefined, lang: string, digits = 0) =>
  n === null || n === undefined || Number.isNaN(n) ? '—' : new Intl.NumberFormat(intlLocale(lang), { maximumFractionDigits: digits }).format(n);

export const fmtTime = (iso: string | null | undefined, lang: string) =>
  iso ? new Intl.DateTimeFormat(intlLocale(lang), { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(iso)) : '—';

export const fmtDate = (iso: string | null | undefined, lang: string) =>
  iso ? new Intl.DateTimeFormat(intlLocale(lang), { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(iso)) : '—';

export const fmtDateTime = (iso: string | null | undefined, lang: string) =>
  iso ? new Intl.DateTimeFormat(intlLocale(lang), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(iso)) : '—';

export function relMinutes(iso: string | null | undefined, lang: string): string {
  if (!iso) return '—';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  const rtf = new Intl.RelativeTimeFormat(intlLocale(lang), { numeric: 'auto' });
  if (Math.abs(mins) < 60) return rtf.format(-mins, 'minute');
  const h = Math.round(mins / 60);
  if (Math.abs(h) < 48) return rtf.format(-h, 'hour');
  return rtf.format(-Math.round(h / 24), 'day');
}

export const pickLang = <T,>(lang: string, en: T, hi: T) => (lang === 'hi' ? hi : en);
