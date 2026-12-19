import { useEffect } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Authenticator } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';
import { useSession } from '../../app/session';
import { backendConfigured } from '../../lib/amplify';
import { custom } from '../../lib/outputs';

function AfterSignIn() {
  const s = useSession();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next');
  useEffect(() => { void s.refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (s.signedIn) nav(s.profile ? next || '/home' : `/onboarding${next ? `?next=${encodeURIComponent(next)}` : ''}`, { replace: true });
  }, [s.signedIn, s.profile, nav, next]);
  return null;
}

export function SignIn() {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const [params] = useSearchParams();
  const next = params.get('next');
  if (!backendConfigured) return <p className="card m-5">{t('common.notConfigured')}</p>;
  if (s.signedIn) return <Navigate to={s.profile ? next || '/home' : '/onboarding'} replace />;
  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <h1 className="text-2xl font-extrabold mb-2">{t('auth.welcomeBack')}</h1>
      <p className="text-slate-300 mb-6">{t('auth.privacyNote')}</p>
      <Authenticator key={i18n.language} socialProviders={custom.googleEnabled ? ['google'] : undefined}>{() => <AfterSignIn />}</Authenticator>
      <p className="mt-6 text-sm text-paper/60">{t('auth.demoHint')}</p>
    </main>
  );
}
