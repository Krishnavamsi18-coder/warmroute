import { Link, Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { useSession } from '../../app/session';
import { Section } from '../../components/ui';
import { DiyaIcon } from '../../components/icons';
import { DOORWAYS, type DoorKey } from './door-data';

/** Each card's own small illustration; it animates gently on hover/focus only. */
function DoorArt({ k }: { k: DoorKey }) {
  if (k === 'citizen') return (
    <div className="door-art relative grid h-40 place-items-center overflow-hidden rounded-sm bg-[linear-gradient(180deg,#03060E,#0F1B33)]" aria-hidden>
      <div className="absolute inset-x-0 bottom-0 h-12 bg-[#12203A]" style={{ clipPath: 'polygon(0 60%,8% 60%,8% 20%,16% 20%,16% 50%,30% 50%,30% 0,34% 0,34% 50%,52% 50%,52% 30%,62% 30%,62% 55%,80% 55%,80% 10%,84% 10%,84% 55%,100% 55%,100% 100%,0 100%)' }} />
      <DiyaIcon className="door-diya relative h-16 w-16 text-ember-500" />
    </div>
  );
  if (k === 'officer') return (
    <div className="door-art relative grid h-40 place-items-center overflow-hidden rounded-sm bg-night-900" aria-hidden>
      <div className="absolute inset-0 opacity-30" style={{ backgroundImage: 'linear-gradient(#9CC9FF22 1px, transparent 1px), linear-gradient(90deg, #9CC9FF22 1px, transparent 1px)', backgroundSize: '16px 16px' }} />
      <div className="radar relative h-28 w-28 rounded-full border border-frost-400/50"><span className="radar-sweep" /></div>
    </div>
  );
  return (
    <div className="door-art relative grid h-40 place-items-center overflow-hidden rounded-sm bg-paper" aria-hidden>
      <div className="flex gap-1">{['3', '5', '8'].map((d, i) => <span key={i} className="flap grid h-16 w-12 place-items-center rounded-sm bg-ink font-mono text-4xl text-paper" style={{ animationDelay: `${i * 120}ms` }}>{d}</span>)}</div>
    </div>
  );
}

/** /signin: three equal doorways. Citizens, NGO officers, partners. */
export function Doorways() {
  const { t } = useTranslation();
  const s = useSession();
  const { search } = useLocation();
  if (s.signedIn) return <Navigate to={s.profile ? new URLSearchParams(search).get('next') || '/home' : '/onboarding'} replace />;
  return (
    <Section className="py-16" as="main" labelledBy="door-title">
      <h1 id="door-title" className="text-5xl sm:text-6xl">{t('door.title')}</h1>
      <p className="mt-4 max-w-[56ch] text-lg text-snow/75">{t('door.sub')}</p>
      <ul className="mt-12 grid gap-6 md:grid-cols-3">
        {DOORWAYS.map((d) => (
          <li key={d.key} className="flex">
            <Link to={`/signin/${d.key}${search}`} className="door-card group flex w-full flex-col gap-6 rounded-md border border-white/10 bg-night-700 p-6 hover:border-white/35 focus-visible:border-white/35">
              <DoorArt k={d.key} />
              <div className="flex-1">
                <p className="text-sm font-semibold text-frost-300">{t(`door.${d.key}.role`)}</p>
                <h2 className="mt-2 text-3xl">{t(`door.${d.key}.name`)}</h2>
                <p className="mt-2 text-snow/75">{t(`door.${d.key}.body`)}</p>
              </div>
              <span className="inline-flex items-center gap-2 font-semibold text-ember-400">{t('door.enter')} <ArrowRight className="h-5 w-5 transition-transform duration-150 group-hover:translate-x-0.5" strokeWidth={1.75} aria-hidden /></span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-8 text-sm text-snow/60">{t('door.demo')}</p>
    </Section>
  );
}
