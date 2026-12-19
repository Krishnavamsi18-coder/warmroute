import { Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../app/session';
import { EmergencyBar } from '../../components/EmergencyBar';

export function Home() {
  const { t } = useTranslation();
  const s = useSession();
  if (s.loading) return <p className="p-6">{t('common.loading')}</p>;
  if (!s.signedIn) return <Navigate to="/signin" replace />;
  if (!s.profile) return <Navigate to="/onboarding" replace />;
  return (
    <main className="mx-auto max-w-3xl px-4 py-6 space-y-5">
      <div>
        <p className="text-ember-400 text-sm font-semibold">{t(`roles.${s.activeRole}`)}</p>
        <h1 className="text-3xl font-extrabold">{t('home.greeting', { name: s.name ?? '' })}</h1>
      </div>
      <EmergencyBar />
      <p className="card text-slate-300">{t('home.comingNext')}</p>
    </main>
  );
}
