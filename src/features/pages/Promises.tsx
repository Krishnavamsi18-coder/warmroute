import { useTranslation } from 'react-i18next';
import { PageTitle } from '../../components/ui';
import { EmergencyBar } from '../../components/EmergencyBar';

const KEYS = ['photos', 'expire', 'location', 'officerLocation', 'docs', 'contact', 'ai', 'emergency'] as const;

export function Promises() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto max-w-2xl px-4 py-6 space-y-6">
      <PageTitle title={t('promises.title')} sub={t('promises.sub')} />
      <ol className="space-y-4">
        {KEYS.map((k) => (
          <li key={k} className="rounded-[16px] border border-white/10 bg-night-800/50 p-5">
            <h2 className="font-bold text-lg">{t(`promises.${k}.title`)}</h2>
            <p className="mt-1 text-paper/80">{t(`promises.${k}.body`)}</p>
          </li>
        ))}
      </ol>
      <EmergencyBar />
    </main>
  );
}
