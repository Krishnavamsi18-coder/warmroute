import { useTranslation } from 'react-i18next';
import { PageTitle, QuoteCard } from '../../components/ui';
import { custom } from '../../lib/outputs';

const SERVICES = ['amplify', 'cognito', 'appsync', 'dynamodb', 'lambda', 's3', 'location', 'bedrock', 'rekognition', 'polly', 'eventbridge', 'ses', 'sns', 'cloudwatch'] as const;

export function About() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto max-w-3xl px-4 py-6 space-y-8">
      <PageTitle title={t('about.title')} sub={t('about.sub')} />
      <section className="rounded-[20px] border-2 border-ember-500/60 p-5">
        <h2 className="text-xl font-bold">{t('about.aiTitle')}</h2>
        <p className="mt-2 text-paper/85">{t('about.aiBody')}</p>
        {!custom.aiEnabled && <p className="mt-3 text-frost-100">{t('about.aiDisabled')}</p>}
      </section>
      <section>
        <h2 className="text-xl font-bold">{t('about.awsTitle')}</h2>
        <dl className="mt-3 divide-y divide-white/8">
          {SERVICES.map((k) => (
            <div key={k} className="py-3 grid sm:grid-cols-[12rem_1fr] gap-1">
              <dt className="font-semibold text-frost-300">{t(`about.svc.${k}.name`)}</dt>
              <dd className="text-paper/80">{t(`about.svc.${k}.use`)}</dd>
            </div>
          ))}
        </dl>
      </section>
      <QuoteCard compact />
      <p className="text-sm text-paper/60">{t('about.hackathon')}</p>
    </main>
  );
}
