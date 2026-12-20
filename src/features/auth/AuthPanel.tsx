import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Authenticator } from '@aws-amplify/ui-react';
import { fetchAuthSession, signOut } from 'aws-amplify/auth';
import '@aws-amplify/ui-react/styles.css';
import { useSession } from '../../app/session';
import { backendConfigured } from '../../lib/amplify';
import { custom } from '../../lib/outputs';
import { Spinner } from '../../components/ui';

export type SessionInfo = ReturnType<typeof useSession>;

/**
 * Confirms the session after the Authenticator reports success, then hands it to the doorway.
 * Stored tokens that are expired or revoked are cleared so the form comes back (no blank page).
 */
function AfterSignIn({ onDone }: { onDone: (s: SessionInfo) => void }) {
  const s = useSession();
  const { t } = useTranslation();
  const [stuck, setStuck] = useState(false);
  const done = useRef(false);
  useEffect(() => {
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
    if (s.signedIn && !done.current) { done.current = true; onDone(s); }
  }, [s, onDone]);
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-4 py-8">
      <Spinner label={t('auth.signingIn')} />
      {stuck && <button type="button" className="btn-ghost ml-auto" onClick={() => void signOut()}>{t('auth.startOver')}</button>}
    </div>
  );
}

/** The Amplify sign-in form, themed per doorway (night / ops / ledger). */
export function AuthPanel({ variant, onDone }: { variant: 'night' | 'ops' | 'ledger'; onDone: (s: SessionInfo) => void }) {
  const { t, i18n } = useTranslation();
  if (!backendConfigured) return <p className="card">{t('common.notConfigured')}</p>;
  return (
    <div className={`auth-${variant}`}>
      <Authenticator key={i18n.language} socialProviders={custom.googleEnabled ? ['google'] : undefined}>
        {() => <AfterSignIn onDone={onDone} />}
      </Authenticator>
    </div>
  );
}
