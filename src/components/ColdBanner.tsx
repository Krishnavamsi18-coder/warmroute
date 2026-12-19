import { useTranslation } from 'react-i18next';
import { useSystemState } from '../app/useOverview';
import { fmtNum } from '../lib/format';

export function ColdBanner() {
  const { t, i18n } = useTranslation();
  const st = useSystemState();
  if (!st?.coldNightMode) return null;
  return (
    <div className="bg-[linear-gradient(90deg,#1e3a5f,#0B1426)] border-b border-frost-300/20 text-frost-100">
      <p className="mx-auto max-w-6xl px-4 py-2 text-sm flex items-center gap-2">
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M12 2v20M4.9 4.9l14.2 14.2M2 12h20M4.9 19.1 19.1 4.9" /></svg>
        <span>{t('cold.banner', { temp: fmtNum(st.nightMinTempC ?? null, i18n.language, 1) })}</span>
      </p>
    </div>
  );
}
