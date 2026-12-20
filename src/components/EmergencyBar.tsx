import { useTranslation } from 'react-i18next';
import { PhoneCall } from 'lucide-react';

/** Calm but unmissable: a red outline and icon, the action is the only solid red. */
export function EmergencyBar() {
  const { t } = useTranslation();
  return (
    <div role="note" className="flex items-center gap-4 rounded-md border border-danger-500/60 bg-night-700 p-4">
      <PhoneCall className="h-6 w-6 shrink-0 text-danger-500" strokeWidth={1.75} aria-hidden />
      <p className="flex-1 font-medium">{t('landing.emergency')}</p>
      <a href="tel:112" className="btn-danger !min-h-12 shrink-0 !rounded-full">{t('home.call112')}</a>
    </div>
  );
}
