import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion } from 'framer-motion';
import { client, call } from '../../lib/api';
import { backendConfigured } from '../../lib/amplify';
import { fmtNum } from '../../lib/format';
import { EmergencyBar } from '../../components/EmergencyBar';
import { QuoteCard } from '../../components/ui';

interface PublicStats { bedsFree: number; blanketsInStock: number; sheltersOpen: number; officersOnDuty: number; peopleHelpedWeek: number; blanketsWeek: number; medianArrivalMinutes: number | null; coldNightMode: boolean; nightMinTempC: number | null }

function Snow() {
  const reduce = useReducedMotion();
  if (reduce) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {Array.from({ length: 34 }, (_, i) => {
        const ember = i % 5 === 0;
        return (
          <motion.span key={i}
            className={`absolute block rounded-full ${ember ? 'bg-ember-500/80 h-1.5 w-1.5 blur-[0.5px]' : 'bg-frost-300/60 h-1 w-1'}`}
            style={{ left: `${(i * 29) % 100}%`, top: ember ? '96%' : '-3%' }}
            animate={{ y: ember ? ['0vh', '-70vh'] : ['0vh', '100vh'], x: ember ? [0, (i % 2 ? 1 : -1) * 20] : [0, (i % 3) * 8], opacity: [0, 1, 0] }}
            transition={{ duration: 8 + (i % 9), repeat: Infinity, delay: (i % 11) * 0.7, ease: 'linear' }} />
        );
      })}
    </div>
  );
}

export function Landing() {
  const { t, i18n } = useTranslation();
  const [stats, setStats] = useState<PublicStats | null>(null);
  const L = i18n.language;
  useEffect(() => {
    if (!backendConfigured) return;
    call<PublicStats>(client.queries.publicStats({ authMode: 'identityPool' })).then(setStats).catch(() => setStats(null));
  }, []);

  return (
    <main>
      <section className="relative overflow-hidden bg-[radial-gradient(90%_70%_at_50%_100%,#4a2208_0%,#1a1410_35%,#0B1426_70%)]">
        <Snow />
        <div className="relative mx-auto max-w-5xl px-5 pt-10 pb-14 grid gap-10 md:grid-cols-[1.1fr_.9fr] items-center">
          <div>
            <p className="text-frost-300 font-semibold" aria-live="polite">
              {stats?.nightMinTempC != null
                ? t('landing.tonight', { temp: fmtNum(stats.nightMinTempC, L, 1), beds: fmtNum(stats.bedsFree, L), officers: fmtNum(stats.officersOnDuty, L) })
                : t('landing.tonightLoading')}
            </p>
            <h1 className="mt-3 text-[2.6rem] sm:text-6xl font-extrabold leading-[1.02] tracking-tight">{t('landing.headline')}</h1>
            <p className="mt-5 text-lg text-paper/80 max-w-xl">{t('landing.body')}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/live" className="btn-ghost">{t('landing.liveShelters')}</Link>
              <Link to="/signin" className="btn-ghost">{t('auth.signIn')}</Link>
            </div>
          </div>
          <div className="grid place-items-center">
            <Link to="/signin?next=%2Freport" className="lantern relative grid place-items-center text-center h-64 w-64 sm:h-72 sm:w-72 rounded-full bg-[radial-gradient(circle_at_50%_40%,#FDE68A_0%,#F59E0B_38%,#F97316_70%,#9A3412_100%)] text-night-950 focus-visible:outline-frost-300">
              <span className="px-8">
                <span className="block text-2xl sm:text-[1.7rem] font-extrabold leading-tight">{t('landing.lanternCta')}</span>
                <span className="block mt-2 text-sm font-semibold opacity-80">{t('landing.lanternSub')}</span>
              </span>
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-5 py-12">
        <h2 className="text-2xl font-bold">{t('landing.howTitle')}</h2>
        <ol className="mt-6 grid gap-6 sm:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <li key={n} className="border-l-2 border-ember-500/60 pl-4">
              <span className="text-ember-400 font-extrabold text-xl tabular-nums">{n}</span>
              <h3 className="mt-1 font-bold text-lg">{t(`landing.how${n}Title`)}</h3>
              <p className="mt-1 text-paper/75">{t(`landing.how${n}Body`)}</p>
            </li>
          ))}
        </ol>
      </section>

      {stats && (
        <section className="mx-auto max-w-5xl px-5 pb-6" aria-label={t('landing.weekTitle')}>
          <h2 className="text-2xl font-bold">{t('landing.weekTitle')}</h2>
          <dl className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-5">
            {[
              [stats.peopleHelpedWeek, t('landing.statHelped')],
              [stats.blanketsWeek, t('landing.statBlankets')],
              [stats.sheltersOpen, t('landing.statShelters')],
              [stats.medianArrivalMinutes, t('landing.statArrival')],
            ].map(([v, label], i) => (
              <div key={i}>
                <dt className="text-paper/65 text-sm">{label}</dt>
                <dd className="text-3xl font-extrabold tabular-nums text-paper">{fmtNum(v as number | null, L, 0)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-paper/50">{t('app.simulatedNote')}</p>
        </section>
      )}

      <section className="mx-auto max-w-5xl px-5 py-10 grid gap-6 md:grid-cols-2 items-start">
        <QuoteCard tempC={stats?.nightMinTempC ?? null} />
        <div className="space-y-4">
          <h2 className="text-2xl font-bold">{t('landing.promiseTitle')}</h2>
          <ul className="space-y-3 text-paper/85">
            {['p1', 'p2', 'p3', 'p4'].map((k) => (
              <li key={k} className="flex gap-3">
                <span aria-hidden className="mt-2 h-2 w-2 shrink-0 rounded-full bg-ember-500" />
                <span>{t(`landing.${k}`)}</span>
              </li>
            ))}
          </ul>
          <Link to="/promises" className="inline-block text-ember-400 underline underline-offset-4 min-h-12 py-3">{t('landing.readPromises')}</Link>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-5 pb-16">
        <EmergencyBar />
        <p className="mt-6 text-center font-quote text-xl text-paper/80">{t('app.taglineRoman')}</p>
      </section>
    </main>
  );
}
