import { useTranslation } from 'react-i18next';

export function EmergencyBar() {
  const { t } = useTranslation();
  return (
    <div role="note" className="flex items-center gap-3 rounded-[16px] bg-danger-600/15 border border-danger-500/40 p-3">
      <p className="flex-1 text-sm font-medium text-red-100">{t('landing.emergency')}</p>
      <a href="tel:112" className="btn-danger !min-h-12 shrink-0">{t('home.call112')}</a>
    </div>
  );
}
