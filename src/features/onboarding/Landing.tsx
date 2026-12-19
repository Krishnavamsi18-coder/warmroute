import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion } from 'framer-motion';
import { EmergencyBar } from '../../components/EmergencyBar';

function Particles() {
  const reduce = useReducedMotion();
  if (reduce) return null;
  const dots = Array.from({ length: 28 }, (_, i) => i);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {dots.map((i) => {
        const ember = i % 4 === 0;
        const left = (i * 37) % 100;
        const dur = 9 + (i % 7);
        return (
          <motion.span
            key={i}
            className={`absolute block rounded-full ${ember ? 'bg-ember-500/70 h-1.5 w-1.5' : 'bg-frost-300/50 h-1 w-1'}`}
            style={{ left: `${left}%`, top: ember ? '100%' : '-2%' }}
            animate={{ y: ember ? ['0vh', '-90vh'] : ['0vh', '95vh'], opacity: [0, 1, 0] }}
            transition={{ duration: dur, repeat: Infinity, delay: (i % 9) * 0.9, ease: 'linear' }}
          />
        );
      })}
    </div>
  );
}

export function Landing() {
  const { t } = useTranslation();
  const steps = [1, 2, 3] as const;
  return (
    <main className="relative min-h-[calc(100dvh-4rem)] overflow-hidden bg-[radial-gradient(ellipse_at_bottom,_#3a1f06_0%,_#0B1426_55%)]">
      <Particles />
      <div className="relative mx-auto max-w-3xl px-5 pt-10 pb-16">
        <p className="text-ember-400 font-semibold">{t('app.tagline')}</p>
        <h1 className="mt-3 text-4xl sm:text-5xl font-extrabold leading-tight">{t('landing.headline')}</h1>
        <p className="mt-4 text-lg text-slate-300 max-w-xl">{t('landing.body')}</p>
        <div className="mt-8 flex flex-col sm:flex-row gap-3">
          <Link to="/signin" className="btn-primary text-lg">{t('landing.cta')}</Link>
        </div>
        <ol className="mt-12 grid gap-4 sm:grid-cols-3">
          {steps.map((n) => (
            <li key={n} className="card">
              <span className="text-ember-500 font-extrabold text-2xl">{n}</span>
              <h2 className="mt-1 font-bold text-lg">{t(`landing.how${n}Title`)}</h2>
              <p className="mt-1 text-slate-300">{t(`landing.how${n}Body`)}</p>
            </li>
          ))}
        </ol>
        <div className="mt-10"><EmergencyBar /></div>
      </div>
    </main>
  );
}
