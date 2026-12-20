import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Authenticator } from '@aws-amplify/ui-react';
import { fetchAuthSession, signOut } from 'aws-amplify/auth';
import { Spinner } from '../../components/ui';
import '@aws-amplify/ui-react/styles.css';
import { useSession } from '../../app/session';
import { backendConfigured } from '../../lib/amplify';
import { custom } from '../../lib/outputs';

function AfterSignIn() {
  const s = useSession();
  const { t } = useTranslation();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next');
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    // The Authenticator trusts tokens in storage. Confirm them; if they are expired or revoked,
    // clear them so the form comes back instead of an empty screen.
    let alive = true;
    (async () => {
      try {
        const ses = await fetchAuthSession();
        if (!ses.tokens) throw new Error('no tokens');
        await s.refresh();
      } catch {
        if (alive) await signOut();
      }
    })();
    const id = setTimeout(() => alive && setStuck(true), 10_000);
    return () => { alive = false; clearTimeout(id); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (s.signedIn) nav(s.profile ? next || '/home' : `/onboarding${next ? `?next=${encodeURIComponent(next)}` : ''}`, { replace: true });
  }, [s.signedIn, s.profile, nav, next]);
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-3 py-8 text-paper/80">
      <Spinner />
      <span>{t('auth.signingIn')}</span>
      {stuck && <button type="button" className="btn-ghost ml-auto" onClick={() => void signOut()}>{t('auth.startOver')}</button>}
    </div>
  );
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
