import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Grain, LinkArrow, Section, SplitText } from '../../components/ui';
import { ENTRANCE_DELAY_MS } from '../../components/shell/Loader';
import { usePublicStats } from '../../app/usePublicStats';
import { fmtNum } from '../../lib/format';

/** First screen: drifting grain gradient, a confident headline revealed word by word, one action. */
export function HomeHero() {
  const { t, i18n } = useTranslation();
  const { stats } = usePublicStats();
  const L = i18n.language;
  const d = ENTRANCE_DELAY_MS;
  return (
    <section className="hero-drift relative isolate flex min-h-[calc(100svh-4rem)] items-center overflow-hidden" aria-labelledby="hero-title">
      <div className="hero-blob hero-blob-a" aria-hidden />
      <div className="hero-blob hero-blob-b" aria-hidden />
      <div className="hero-blob hero-blob-c" aria-hidden />
      <Grain />
      <Section className="relative py-24">
        <p className="enter text-frost-300" style={{ animationDelay: `${d}ms` }} aria-live="polite">
          {stats
            ? t('landing.tonight', { temp: fmtNum(stats.nightMinTempC ?? 0, L, 1), beds: fmtNum(stats.bedsFree, L), officers: fmtNum(stats.officersOnDuty, L) })
            : t('landing.tonightLoading')}
        </p>
        <SplitText as="h1" text={t('home.heroTitle')} delay={d + 60} className="mt-6 block max-w-[14ch] text-5xl leading-[1.05] sm:text-6xl lg:text-8xl lg:leading-[1]" />
        <p className="enter mt-8 max-w-[56ch] text-lg text-snow/80" style={{ animationDelay: `${d + 500}ms` }}>{t('home.heroBody')}</p>
        <div className="enter mt-8 flex flex-wrap items-center gap-6" style={{ animationDelay: `${d + 620}ms` }}>
          <Link to="/report" className="btn-primary !min-h-16 !rounded-full !px-8 text-lg">{t('landing.lanternCta')} <ArrowRight className="h-5 w-5" strokeWidth={1.75} aria-hidden /></Link>
          <LinkArrow to="/live">{t('home.seeBeds')}</LinkArrow>
        </div>
        <p className="enter mt-8 text-sm text-snow/60" style={{ animationDelay: `${d + 700}ms` }}>{t('landing.emergency')} <a href="tel:112" className="font-semibold text-snow underline underline-offset-4">112</a></p>
      </Section>
      <button type="button" className="explore enter absolute bottom-8 right-4 flex min-h-12 items-center gap-4 px-2 text-sm text-snow/80 hover:text-snow sm:right-8"
        style={{ animationDelay: `${d + 900}ms` }}
        onClick={() => document.getElementById('story')?.scrollIntoView({ behavior: 'smooth' })}>
        {t('home.explore')}
        <span className="explore-mouse" aria-hidden><span className="explore-dot" /></span>
      </button>
    </section>
  );
}
