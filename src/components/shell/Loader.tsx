import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Grain } from '../ui/Grain';

const KEY = 'warmroute.lastVisit';
const DAY = 86_400_000;

/** Decided once per page load, so the hero can delay its entrance until the loader lifts. */
export const LOADER_ACTIVE = shouldShow();
export const ENTRANCE_DELAY_MS = LOADER_ACTIVE ? 1000 : 0;

function shouldShow() {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    const last = Number(localStorage.getItem(KEY) ?? 0);
    localStorage.setItem(KEY, String(Date.now()));
    return Date.now() - last > DAY;
  } catch { return false; }
}

/** First visit in 24 h: the mark draws its outline, the flame catches, then the page fades in (1.1 s). */
export function Loader() {
  const { t } = useTranslation();
  const [show] = useState(LOADER_ACTIVE);
  const [gone, setGone] = useState(!show);
  useEffect(() => {
    if (!show) return;
    const id = setTimeout(() => setGone(true), 1150);
    return () => clearTimeout(id);
  }, [show]);
  if (gone) return null;
  return (
    <div className="loader fixed inset-0 z-[80] grid place-items-center bg-night-900" role="status" aria-label={t('loader.label')}>
      <Grain />
      <svg viewBox="0 0 64 64" className="relative h-24 w-24" aria-hidden>
        <path className="loader-house" pathLength={1} d="M12 30 L32 13 L52 30 V52 H12 Z" fill="none" stroke="#9CC9FF" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        <path className="loader-flame" d="M32 47c-6 0-9-4-9-8.5 0-5 4.5-7.5 5.5-12 2.5 2 3 4.5 2.8 6.5 1.7-1 3-3 3.2-5.5 3.7 3 6.5 6.5 6.5 11 0 4.5-3 8.5-9 8.5z" fill="#FF8A3D" />
      </svg>
    </div>
  );
}
