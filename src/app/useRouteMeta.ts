import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const TITLES: [RegExp, string, string?][] = [
  [/^\/$/, 'meta.home', 'meta.homeDesc'],
  [/^\/signin/, 'meta.signin'],
  [/^\/report\/./, 'meta.reportStatus'],
  [/^\/report$/, 'meta.report'],
  [/^\/live/, 'meta.live', 'meta.liveDesc'],
  [/^\/quest/, 'meta.quest'],
  [/^\/saath/, 'meta.saath'],
  [/^\/donate/, 'meta.donate'],
  [/^\/officer|^\/survey/, 'meta.officer'],
  [/^\/manager/, 'meta.manager'],
  [/^\/insights/, 'meta.insights'],
  [/^\/authority/, 'meta.authority'],
  [/^\/admin/, 'meta.admin'],
  [/^\/promises/, 'meta.promises', 'meta.promisesDesc'],
  [/^\/trust/, 'meta.trust'],
  [/^\/about/, 'meta.about'],
  [/^\/me/, 'meta.me'],
  [/^\/home/, 'meta.home2'],
  [/^\/feedback/, 'meta.feedback'],
  [/^\/language/, 'meta.language'],
];

/** Sets a real <title>, description and Open Graph title for every route, in the current language. */
export function useRouteMeta() {
  const { pathname } = useLocation();
  const { t, i18n } = useTranslation();
  useEffect(() => {
    const hit = TITLES.find(([re]) => re.test(pathname));
    const title = hit ? (pathname === '/' ? t(hit[1]) : `${t(hit[1])} | WarmRoute`) : 'WarmRoute';
    document.title = title;
    const desc = t(hit?.[2] ?? 'meta.homeDesc');
    const set = (sel: string, attr: string, val: string) => document.querySelector(sel)?.setAttribute(attr, val);
    set('meta[name="description"]', 'content', desc);
    set('meta[property="og:title"]', 'content', title);
    set('meta[property="og:description"]', 'content', desc);
    document.documentElement.lang = i18n.language === 'hi' ? 'hi' : 'en';
  }, [pathname, t, i18n.language]);
}
