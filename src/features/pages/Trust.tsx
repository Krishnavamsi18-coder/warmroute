import { useTranslation } from 'react-i18next';
import { PageTitle } from '../../components/ui';
import { TRUST } from '../../../shared/trust-config';

/** "How trust works / भरोसा कैसे बनता है" — every number comes from shared/trust-config.ts. */
export function TrustPage() {
  const { t } = useTranslation();
  const rows: [string, string, string][] = [
    ['start', `${TRUST.start}`, 'paper'],
    ['verified', `+${TRUST.verifiedDelta}`, 'ok'],
    ['notFound', `${TRUST.notFoundDelta}`, 'frost'],
    ['false', `${TRUST.falseDelta}`, 'danger'],
  ];
  const tone: Record<string, string> = { paper: 'text-paper', ok: 'text-ok-500', frost: 'text-frost-300', danger: 'text-danger-500' };
  return (
    <main className="mx-auto max-w-2xl px-4 py-6 space-y-6">
      <PageTitle title={t('trust.title')} sub={t('trust.sub')} />
      <dl className="divide-y divide-white/8 rounded-[20px] border border-white/10">
        {rows.map(([k, v, c]) => (
          <div key={k} className="flex items-center justify-between gap-4 px-5 py-4">
            <dt>{t(`trust.rows.${k}`)}</dt>
            <dd className={`text-2xl font-extrabold tabular-nums ${tone[c]}`}>{v}</dd>
          </div>
        ))}
      </dl>
      <section className="space-y-3">
        <h2 className="text-xl font-bold">{t('trust.lowTitle')}</h2>
        <p className="text-paper/80">{t('trust.lowBody', { n: TRUST.lowTierAfterFalseCount, days: TRUST.falseWindowDays })}</p>
        <h2 className="text-xl font-bold">{t('trust.recoverTitle')}</h2>
        <p className="text-paper/80">{t('trust.recoverBody', { n: TRUST.recoveryVerifiedStreak })}</p>
        <h2 className="text-xl font-bold">{t('trust.honorTitle')}</h2>
        <p className="text-paper/80">{t('trust.honorBody', { score: TRUST.honorMinScore, n: TRUST.honorMinVerified })}</p>
        <h2 className="text-xl font-bold">{t('trust.fairTitle')}</h2>
        <ul className="list-disc pl-5 space-y-1 text-paper/80">
          <li>{t('trust.fair1', { min: TRUST.falseMarkMinMinutesAfterArrival })}</li>
          <li>{t('trust.fair2')}</li>
          <li>{t('trust.fair3')}</li>
          <li>{t('trust.fair4')}</li>
        </ul>
      </section>
    </main>
  );
}
