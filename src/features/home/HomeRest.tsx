import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { MapPin, Navigation, KeyRound, BedDouble, Phone, Code, ArrowRight, Play, Flame, Users, HeartHandshake } from 'lucide-react';
import { StoryStage } from './story/StoryStage';
import { Counter, LinkArrow, Section, Skeleton, SplitText, Grain } from '../../components/ui';
import { usePublicStats } from '../../app/usePublicStats';
import { getLenis } from '../../lib/smoothScroll';
import { quoteOfTheNight } from '../../content/quotes';
import { BlanketIcon } from '../../components/icons';

gsap.registerPlugin(useGSAP, ScrollTrigger);

const REPO = 'https://github.com/Krishnavamsi18-coder/warmroute';

/** Everything after the hero: the pinned story, then the product sections, ending at dawn. */
export default function HomeRest() {
  const root = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    // Midnight → dawn: the page itself warms as you reach the end (reverted when you leave).
    gsap.timeline({ scrollTrigger: { trigger: '#impact', start: 'top bottom', endTrigger: '#quote', end: 'center center', scrub: true } })
      .fromTo(document.body, { backgroundColor: '#070B18' }, { backgroundColor: '#0F1B33', ease: 'none', duration: 1 })
      .to(document.body, { backgroundColor: '#3A5A7A', ease: 'none', duration: 1 })
      .to(document.body, { backgroundColor: '#F6C9A8', ease: 'none', duration: 1 })
      .to(document.body, { backgroundColor: '#FBEFE6', ease: 'none', duration: 1 });
    // Oversized titles slide behind their sections.
    gsap.utils.toArray<HTMLElement>('.big-title').forEach((el) => {
      gsap.fromTo(el, { xPercent: 4 }, { xPercent: -10, ease: 'none', scrollTrigger: { trigger: el.parentElement, start: 'top bottom', end: 'bottom top', scrub: true } });
    });
  }, { scope: root });

  return (
    <div ref={root} className="relative">
      <StoryStage mode="scroll" id="story" afterId="after-story" />
      <div id="after-story" tabIndex={-1} className="outline-none">
        <TonightStrip />
        <Statement />
        <Tiles />
        <StoryFilm />
        <HowItWorks />
        <Impact />
        <Marquee />
        <QuoteSection />
        <HomeFooter />
      </div>
    </div>
  );
}

function TonightStrip() {
  const { t } = useTranslation();
  const { stats } = usePublicStats();
  const items = [
    { v: stats?.bedsFree, k: 'cBeds', tone: 'text-jade-500' },
    { v: stats?.blanketsInStock, k: 'cBlankets', tone: 'text-ember-500' },
    { v: stats?.officersOnDuty, k: 'cOfficers', tone: 'text-frost-300' },
    { v: stats?.peopleHelpedWeek, k: 'cHelped', tone: 'text-snow' },
  ];
  return (
    <Section className="py-24" labelledBy="tonight-title">
      <h2 id="tonight-title" className="text-3xl">{t('home.tonightTitle')}</h2>
      <dl className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4" aria-live="polite">
        {items.map((it) => (
          <div key={it.k} className="border-t border-white/12 pt-6">
            <dd className={`font-display text-6xl ${it.tone}`}>{it.v == null ? <Skeleton className="h-16 w-32" /> : <Counter value={it.v} />}</dd>
            <dt className="mt-2 font-semibold">{t(`home.${it.k}`)}</dt>
            <p className="mt-1 text-sm text-snow/70">{t(`home.${it.k}Sub`)}</p>
          </div>
        ))}
      </dl>
      <p className="mt-6 text-sm text-snow/60">{t('home.simulated')}</p>
    </Section>
  );
}

function Statement() {
  const { t } = useTranslation();
  return (
    <Section className="py-24" labelledBy="statement-title">
      <h2 id="statement-title" className="text-5xl leading-[1] sm:text-8xl">
        <SplitText text={t('home.statement1')} className="block" />
        <SplitText text={t('home.statement2')} className="block text-ember-500" delay={200} />
      </h2>
      <div className="mt-12 grid gap-8 lg:grid-cols-[1fr_1fr]">
        <p className="max-w-[60ch] text-lg text-snow/80 lg:col-start-2">{t('home.statementBody')}</p>
        <div className="flex flex-wrap gap-8 lg:col-start-2">
          <LinkArrow href="#how">{t('home.howLink')}</LinkArrow>
          <LinkArrow to="/promises">{t('home.promisesLink')}</LinkArrow>
        </div>
      </div>
    </Section>
  );
}

const TILES = [
  { key: 'report', to: '/report', label: 'home.tileReport', Icon: MapPin },
  { key: 'dispatch', to: '/live', label: 'home.tileDispatch', Icon: Navigation },
  { key: 'live', to: '/live', label: 'home.tileLive', Icon: BedDouble },
  { key: 'quest', to: '/quest', label: 'home.tileQuest', Icon: Flame },
  { key: 'saath', to: '/saath', label: 'home.tileSaath', Icon: Users },
  { key: 'donor', to: '/donate', label: 'home.tileDonor', Icon: HeartHandshake },
];

/** A looping clip of the real app (animated WebP). The still poster shows first; the clip
 *  loads only once the tile scrolls into view, and never for reduced motion. */
function Tile({ k, to, label, tall }: { k: string; to: string; label: string; tall?: boolean }) {
  const Icon = TILES.find((x) => x.key === k)?.Icon ?? MapPin;
  const { t } = useTranslation();
  const ref = useRef<HTMLImageElement>(null);
  const [play, setPlay] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setPlay(true); io.disconnect(); } }, { rootMargin: '200px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Link to={to} className={`group relative block overflow-hidden rounded-md border border-white/10 bg-night-700 ${tall ? 'aspect-[4/5]' : 'aspect-[4/3]'}`}>
      <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(80%_80%_at_30%_20%,#1A2B4A,#0F1B33)]" aria-hidden>
        <Icon className="h-16 w-16 text-ember-500/80" strokeWidth={1.25} />
      </div>
      <img ref={ref} src={play ? `/media/tiles/${k}.anim.webp` : `/media/tiles/${k}.webp`} alt={t(label)} loading="lazy" decoding="async"
        className="relative h-full w-full object-cover object-top transition-transform duration-[1200ms] ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.04]" />
      <span className="absolute left-4 top-4 z-10 rounded-full bg-night-900/85 px-4 py-2 text-sm font-semibold">{t(label)}</span>
    </Link>
  );
}

function Tiles() {
  const { t } = useTranslation();
  const cols = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    gsap.utils.toArray<HTMLElement>('.tile-col').forEach((c, i) => {
      gsap.fromTo(c, { y: [0, 40, 16][i] }, { y: [0, -40, -16][i], ease: 'none', scrollTrigger: { trigger: cols.current, start: 'top bottom', end: 'bottom top', scrub: true } });
    });
  }, { scope: cols });
  return (
    <section className="relative overflow-hidden py-24" aria-labelledby="tiles-title">
      <p className="big-title pointer-events-none absolute left-0 top-16 whitespace-nowrap font-display text-7xl uppercase text-white/10 sm:text-9xl" aria-hidden>{t('home.tilesTitle')}</p>
      <Section>
        <h2 id="tiles-title" className="sr-only">{t('home.tilesTitle')}</h2>
        <div ref={cols} className="relative mt-24 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="tile-col grid gap-4"><Tile k={TILES[0].key} to={TILES[0].to} label={TILES[0].label} tall /><Tile k={TILES[3].key} to={TILES[3].to} label={TILES[3].label} /></div>
          <div className="tile-col grid gap-4 lg:pt-16"><Tile k={TILES[1].key} to={TILES[1].to} label={TILES[1].label} /><Tile k={TILES[4].key} to={TILES[4].to} label={TILES[4].label} tall /></div>
          <div className="tile-col grid gap-4 sm:col-span-2 sm:grid-cols-2 lg:col-span-1 lg:grid-cols-1"><Tile k={TILES[2].key} to={TILES[2].to} label={TILES[2].label} tall /><Tile k={TILES[5].key} to={TILES[5].to} label={TILES[5].label} /></div>
        </div>
      </Section>
    </section>
  );
}

/** The story again as a short film in a frame that grows from 70% to full width. */
function StoryFilm() {
  const { t } = useTranslation();
  const frame = useRef<HTMLDivElement>(null);
  const api = useRef<{ play: () => void } | null>(null);
  const loc = useLocation();
  const onReady = useCallback((a: { play: () => void }) => { api.current = a; }, []);
  useGSAP(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    gsap.fromTo(frame.current, { width: '70%' }, { width: '100%', ease: 'none', scrollTrigger: { trigger: frame.current, start: 'top 90%', end: 'top 20%', scrub: true } });
  }, { scope: frame });
  useEffect(() => {
    const go = () => {
      const el = document.getElementById('story-film');
      if (!el) return;
      const lenis = getLenis();
      if (lenis) lenis.scrollTo(el, { offset: -(window.innerHeight - el.offsetHeight) / 2, duration: 2.4 });
      else el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => api.current?.play(), 1600);
    };
    if (loc.hash === '#story-film') window.setTimeout(go, 400);
    window.addEventListener('warmroute:play-story', go);
    return () => window.removeEventListener('warmroute:play-story', go);
  }, [loc.hash]);
  return (
    <Section className="py-24" labelledBy="film-title">
      <h2 id="film-title" className="text-3xl">{t('home.filmTitle')}</h2>
      <div ref={frame} className="mx-auto mt-8 w-full" id="story-film">
        <StoryStage mode="film" onReady={onReady} />
      </div>
      <button type="button" className="sr-only" onClick={() => api.current?.play()}><Play aria-hidden />{t('menu.playStory')}</button>
    </Section>
  );
}

const STEPS = [
  { k: 'how1', Icon: MapPin },
  { k: 'how2', Icon: Navigation },
  { k: 'how3', Icon: KeyRound },
  { k: 'how4', Icon: BedDouble },
];

/** Four steps: a pinned horizontal run on desktop, a plain list on phones. Each shows the real UI piece. */
function HowItWorks() {
  const { t } = useTranslation();
  const wrap = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLOListElement>(null);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add('(min-width: 1024px) and (prefers-reduced-motion: no-preference)', () => {
      const el = track.current!;
      gsap.to(el, {
        x: () => -(el.scrollWidth - window.innerWidth + 96), ease: 'none',
        scrollTrigger: { trigger: wrap.current, start: 'top top', end: () => `+=${el.scrollWidth}`, pin: true, scrub: 1, invalidateOnRefresh: true },
      });
    });
  }, { scope: wrap });
  return (
    <section id="how" ref={wrap} className="relative overflow-hidden py-24 lg:flex lg:h-[100svh] lg:flex-col lg:justify-center" aria-labelledby="how-title">
      <p className="big-title pointer-events-none absolute left-0 top-16 whitespace-nowrap font-display text-7xl uppercase text-white/10 sm:text-9xl lg:top-[12%]" aria-hidden>{t('home.howLink')}</p>
      <Section><h2 id="how-title" className="relative mt-16 text-3xl">{t('home.howTitle')}</h2></Section>
      <ol ref={track} className="mt-12 flex flex-col gap-6 px-4 sm:px-6 lg:w-max lg:flex-row lg:pl-[max(24px,calc((100vw-1200px)/2+24px))]">
        {STEPS.map((s, i) => (
          <li key={s.k} className="flex flex-col gap-6 rounded-md border border-white/10 bg-night-700 p-6 lg:w-[440px]">
            <div className="flex items-center gap-4">
              <span className="grid h-12 w-12 place-items-center rounded-full bg-ember-500/12 text-ember-500"><s.Icon className="h-6 w-6" strokeWidth={1.75} aria-hidden /></span>
              <span className="text-sm tabular-nums text-frost-300">{String(i + 1).padStart(2, '0')}</span>
            </div>
            <div>
              <h3 className="text-2xl">{t(`home.${s.k}`)}</h3>
              <p className="mt-2 text-snow/75">{t(`home.${s.k}Body`)}</p>
            </div>
            <StepDemo i={i} />
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Small, faithful pieces of the real screens for each step. */
function StepDemo({ i }: { i: number }) {
  const { t } = useTranslation();
  if (i === 0) return (
    <div className="rounded-sm border border-white/8 bg-night-900 p-4" aria-hidden>
      <p className="text-sm text-snow/70">{t('story.phoneWhere')}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {['story.phonePeople', 'story.phoneElderly', 'story.phoneNoBlanket'].map((k) => <span key={k} className="rounded-full border border-ember-500/60 bg-ember-500/12 px-2 py-1 text-sm text-ember-400">{t(k)}</span>)}
      </div>
    </div>
  );
  if (i === 1) return (
    <div className="flex items-center gap-4 rounded-sm border border-white/8 bg-night-900 p-4" aria-hidden>
      <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90"><circle cx="32" cy="32" r="26" stroke="rgba(255,255,255,.12)" strokeWidth="6" fill="none" /><circle cx="32" cy="32" r="26" stroke="#FF8A3D" strokeWidth="6" fill="none" strokeDasharray="163" strokeDashoffset="50" strokeLinecap="round" /></svg>
      <div><p className="font-display text-2xl tabular-nums">{t('story.eta', { n: 6 })}</p><p className="text-sm text-snow/70">Garmi Foundation</p></div>
    </div>
  );
  if (i === 2) return (
    <div className="flex gap-2" aria-hidden>
      {['4', '7', '1', '9'].map((d, j) => <span key={j} className="grid h-16 w-12 place-items-center rounded-sm border border-white/15 bg-night-900 font-display text-3xl tabular-nums">{d}</span>)}
    </div>
  );
  return (
    <div className="flex items-center gap-4 rounded-sm border border-jade-500/40 bg-jade-500/8 p-4" aria-hidden>
      <BedDouble className="h-8 w-8 text-jade-500" strokeWidth={1.75} />
      <div><p className="font-semibold">Nizamuddin Family Shelter</p><p className="text-sm text-snow/70">{t('story.optShelterSub')}</p></div>
    </div>
  );
}

function Impact() {
  const { t } = useTranslation();
  const { stats } = usePublicStats();
  const cards = [
    { v: stats?.medianArrivalMinutes, k: 'iArrival' },
    { v: stats?.peopleHelpedWeek, k: 'iHelped' },
    { v: stats?.bedsFilledWeek, k: 'iBeds' },
    { v: stats?.blanketsWeek, k: 'iBlankets' },
  ];
  return (
    <Section id="impact" className="py-24" labelledBy="impact-title">
      <h2 id="impact-title" className="text-3xl">{t('home.impactTitle')}</h2>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {cards.map((c) => (
          <div key={c.k} className="rounded-md border border-white/10 bg-night-700 p-8">
            <p className="font-display text-7xl text-ember-500">{c.v == null ? <Skeleton className="h-20 w-40" /> : <Counter value={Math.round(c.v)} />}</p>
            <p className="mt-2 text-lg">{t(`home.${c.k}`)}</p>
          </div>
        ))}
      </div>
      <p className="mt-6 inline-flex rounded-full bg-night-700 px-4 py-2 text-sm text-snow/80">{t('home.simulated')}</p>
    </Section>
  );
}

function MarqueeRow({ items, reverse, lang }: { items: string[]; reverse?: boolean; lang: string }) {
  return (
    <div className="marquee-row flex overflow-hidden" lang={lang}>
      {[0, 1].map((copy) => (
        <ul key={copy} className={`marquee-track flex shrink-0 items-center gap-12 pr-12 ${reverse ? 'is-reverse' : ''}`} aria-hidden={copy === 1 || undefined}>
          {items.map((s) => <li key={s} className="flex items-center gap-12 whitespace-nowrap font-display text-4xl sm:text-5xl"><span>{s}</span><BlanketIcon className="h-8 w-8 text-ember-500" /></li>)}
        </ul>
      ))}
    </div>
  );
}

function Marquee() {
  const { t } = useTranslation();
  const en = [1, 2, 3, 4, 5].map((n) => t(`home.slogan${n}`, { lng: 'en' }));
  const hi = [1, 2, 3, 4, 5].map((n) => t(`home.slogan${n}`, { lng: 'hi' }));
  return (
    <section className="marquee my-12 space-y-6 border-y border-white/10 bg-night-900 py-12 text-snow" aria-label={t('home.slogan1')}>
      <MarqueeRow items={en} lang="en" />
      <MarqueeRow items={hi} lang="hi" reverse />
    </section>
  );
}

function QuoteSection() {
  const { t, i18n } = useTranslation();
  const q = quoteOfTheNight(new Date().getDate());
  const hi = i18n.language === 'hi';
  return (
    <Section id="quote" narrow className="py-32 text-ink" labelledBy="quote-title">
      <p id="quote-title" className="font-semibold text-ember-600">{t('home.quoteTitle')}</p>
      <figure className="mt-6">
        <blockquote><SplitText as="p" text={`“${hi ? q.hi : q.en}”`} stagger={80} className="block font-display text-4xl leading-[1.15] sm:text-5xl" /></blockquote>
        <figcaption className="mt-6 text-lg text-ink/70">{hi ? q.byHi : q.byEn}</figcaption>
      </figure>
    </Section>
  );
}

function HomeFooter() {
  const { t } = useTranslation();
  const lines = [
    { n: '112', k: 'h112' }, { n: '102', k: 'h102' }, { n: '1098', k: 'h1098' }, { n: '181', k: 'h181' },
  ];
  const links = [
    { to: '/live', k: 'nav.live' }, { to: '/saath', k: 'nav.saath' }, { to: '/donate', k: 'nav.donate' },
    { to: '/promises', k: 'nav.promises' }, { to: '/trust', k: 'trust.title' }, { to: '/about', k: 'nav.about' },
  ];
  return (
    <footer className="relative overflow-hidden pb-12 pt-24 text-ink">
      <Grain opacity={0.04} />
      <Section className="relative">
        <p className="max-w-[14ch] font-display text-5xl leading-[1] sm:text-8xl" lang="hi-Latn">{t('home.footerLine')}</p>
        <p className="mt-4 text-lg text-ink/75">{t('home.footerSub')}</p>
        <Link to="/report" className="btn-primary mt-8 !rounded-full">{t('menu.reportSomeone')} <ArrowRight className="h-5 w-5" strokeWidth={1.75} aria-hidden /></Link>

        <div className="mt-24 grid gap-12 border-t border-ink/15 pt-12 sm:grid-cols-3">
          <div>
            <h2 className="text-lg">{t('home.helplines')}</h2>
            <ul className="mt-4 space-y-2">
              {lines.map((l) => (
                <li key={l.n}><a href={`tel:${l.n}`} className="inline-flex min-h-12 items-center gap-2 hover:text-ember-600"><Phone className="h-4 w-4" strokeWidth={1.75} aria-hidden /><span className="font-semibold tabular-nums">{l.n}</span> <span className="text-ink/70">{t(`home.${l.k}`)}</span></a></li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-lg">{t('home.siteLinks')}</h2>
            <ul className="mt-4 space-y-2">
              {links.map((l) => <li key={l.to}><Link to={l.to} className="inline-flex min-h-12 items-center underline decoration-ink/25 underline-offset-8 hover:decoration-ember-600">{t(l.k)}</Link></li>)}
            </ul>
          </div>
          <div>
            <a href={REPO} className="inline-flex min-h-12 items-center gap-2 font-semibold underline decoration-ink/25 underline-offset-8 hover:decoration-ember-600" rel="noreferrer" target="_blank">
              <Code className="h-5 w-5" strokeWidth={1.75} aria-hidden />{t('home.github')}
            </a>
            <p className="mt-4 text-ink/75">{t('home.builtFor')}</p>
            <p className="mt-8 text-sm text-ink/60">{t('home.copyright')}</p>
          </div>
        </div>
      </Section>
    </footer>
  );
}
