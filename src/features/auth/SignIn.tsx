import { useEffect } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Authenticator } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';
import { useSession } from '../../app/session';
import { backendConfigured } from '../../lib/amplify';

function AfterSignIn() {
  const s = useSession();
  const nav = useNavigate();
  useEffect(() => { void s.refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (s.signedIn) nav(s.profile ? '/home' : '/onboarding', { replace: true });
  }, [s.signedIn, s.profile, nav]);
  return null;
}

export function SignIn() {
  const { t } = useTranslation();
  const s = useSession();
  if (!backendConfigured) return <p className="card m-5">{t('common.notConfigured')}</p>;
  if (s.signedIn) return <Navigate to={s.profile ? '/home' : '/onboarding'} replace />;
  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <h1 className="text-2xl font-extrabold mb-2">{t('auth.welcomeBack')}</h1>
      <p className="text-slate-300 mb-6">{t('auth.privacyNote')}</p>
      <Authenticator socialProviders={['google']}>{() => <AfterSignIn />}</Authenticator>
    </main>
  );
}
