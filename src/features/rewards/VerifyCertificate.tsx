import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { client, call } from '../../lib/api';
import { useSession } from '../../app/session';
import { Notice, Spinner } from '../../components/ui';
import { fmtDate } from '../../lib/format';

export function VerifyCertificate() {
  const { certId = '' } = useParams();
  const { t, i18n } = useTranslation();
  const s = useSession();
  const [r, setR] = useState<{ valid: boolean; name?: string; jobs?: number; verified?: number; hours?: number; points?: number; issuedAt?: string } | null>(null);
  useEffect(() => {
    if (s.loading) return;
    call<typeof r>(client.queries.verifyCertificate({ certId }, { authMode: s.signedIn ? 'userPool' : 'identityPool' })).then(setR).catch(() => setR({ valid: false }));
  }, [certId, s.loading]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!r) return <div className="p-8 grid place-items-center"><Spinner /></div>;
  return (
    <main className="mx-auto max-w-xl px-4 py-10 space-y-4">
      <h1 className="text-2xl font-bold">{t('cert.verifyTitle')}</h1>
      {r.valid ? (
        <Notice tone="ok">
          <p className="text-lg font-bold">{t('cert.valid', { name: r.name })}</p>
          <p className="mt-1">{t('cert.details', { verified: r.verified ?? 0, jobs: r.jobs ?? 0, hours: r.hours ?? 0, points: r.points ?? 0 })}</p>
          <p className="mt-1 text-sm">{t('cert.issued', { date: fmtDate(r.issuedAt, i18n.language) })}</p>
        </Notice>
      ) : <Notice tone="error">{t('cert.invalid')}</Notice>}
    </main>
  );
}
