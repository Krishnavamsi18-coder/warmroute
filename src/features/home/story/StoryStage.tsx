import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ScrollToPlugin } from 'gsap/ScrollToPlugin';
import { MotionPathPlugin } from 'gsap/MotionPathPlugin';
import { useGSAP } from '@gsap/react';
import { Thermometer, MapPin, Loader2, Play, Pause, ChevronLeft, ChevronRight, BedDouble, ArrowRight } from 'lucide-react';
import { StoryArt } from './StoryArt';
import { StoryMist } from './StoryMist';
import { buildStoryTimeline, buildAmbientLoops, SCENES } from './buildStoryTimeline';
import { DOORWAYS } from '../../auth/door-data';
import { usePublicStats } from '../../../app/usePublicStats';
import { fmtNum } from '../../../lib/format';
import { getLenis } from '../../../lib/smoothScroll';
import { BlanketIcon } from '../../../components/icons';

gsap.registerPlugin(useGSAP, ScrollTrigger, ScrollToPlugin, MotionPathPlugin);

type Mode = 'scroll' | 'film';
const FILM_SECONDS = 56;

/**
 * "Ek Raat, Ek Kambal": the seven-scene story. In `scroll` mode it pins and scrubs with the page;
 * in `film` mode it plays inside a frame. With reduced motion both become seven still frames you
 * step through. Dignity: the person is a calm silhouette, is asked first, and chooses.
 */
export function StoryStage({ mode, id, afterId, onReady }: { mode: Mode; id?: string; afterId?: string; onReady?: (api: { play: () => void }) => void }) {
  const { t, i18n } = useTranslation();
  const root = useRef<HTMLElement>(null);
  const tempRef = useRef<HTMLSpanElement>(null);
  const etaRef = useRef<HTMLSpanElement>(null);
  const tlRef = useRef<gsap.core.Timeline | null>(null);
  const stRef = useRef<ScrollTrigger | null>(null);
  const autoRef = useRef<gsap.core.Tween | null>(null);
  const [scene, setScene] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [still, setStill] = useState(false);
  const { stats } = usePublicStats();
  const L = i18n.language;

  const sceneAt = (tl: gsap.core.Timeline) => {
    const time = tl.time();
    let idx = 0;
    SCENES.forEach((l, i) => { if (time >= tl.labels[l] - 0.001) idx = i; });
    return idx;
  };
  /** Time at which scene i is fully played out (just before the next label). */
  const sceneEnd = (tl: gsap.core.Timeline, i: number) => (i < SCENES.length - 1 ? tl.labels[SCENES[i + 1]] - 0.05 : tl.labels.end);

  useGSAP(() => {
    const q = gsap.utils.selector(root);
    const tl = buildStoryTimeline(q, tempRef.current, etaRef.current, (n) => t('story.eta', { n }));
    const loops = buildAmbientLoops(q);
    tlRef.current = tl;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setStill(reduce);
    tl.eventCallback('onUpdate', () => setScene((cur) => { const n = sceneAt(tl); return n === cur ? cur : n; }));

    if (reduce) {
      tl.seek(sceneEnd(tl, 0));
      return;
    }
    // Ambient loops only while the stage is on screen.
    ScrollTrigger.create({ trigger: root.current, start: 'top bottom', end: 'bottom top', onToggle: (self) => loops.forEach((l) => (self.isActive ? l.play() : l.pause())) });

    if (mode === 'scroll') {
      stRef.current = ScrollTrigger.create({
        trigger: root.current, start: 'top top+=64', end: () => `+=${window.innerHeight * 9}`,
        pin: true, scrub: 1.4, animation: tl, anticipatePin: 1,
      });
    } else {
      tl.timeScale(tl.duration() / FILM_SECONDS);
      // Showreel: plays by itself while in view, rests 2.5 s on the dawn frame, then loops.
      let rest: gsap.core.Tween | null = null;
      tl.eventCallback('onComplete', () => { rest = gsap.delayedCall(2.5, () => { tl.progress(0).play(); }); });
      const start = () => { if (tl.progress() >= 0.999) tl.progress(0); tl.play(); setPlaying(true); };
      const stop = () => { rest?.kill(); tl.pause(); setPlaying(false); };
      ScrollTrigger.create({ trigger: root.current, start: 'top 75%', end: 'bottom 25%', onEnter: start, onEnterBack: start, onLeave: stop, onLeaveBack: stop });
      tl.seek(sceneEnd(tl, 0)).pause();
    }
  }, { scope: root, dependencies: [L, mode], revertOnUpdate: true });

  const play = useCallback(() => {
    const tl = tlRef.current;
    if (!tl) return;
    if (still) { tl.seek(sceneEnd(tl, Math.min(SCENES.length - 1, sceneAt(tl) + 1))); return; }
    if (mode === 'film') {
      if (tl.progress() >= 0.999) tl.progress(0);
      tl.play(); setPlaying(true); return;
    }
    const st = stRef.current;
    if (!st) return;
    autoRef.current?.kill();
    setPlaying(true);
    autoRef.current = gsap.to(window, {
      scrollTo: { y: st.end, autoKill: true, onAutoKill: () => setPlaying(false) },
      duration: Math.max(2, (1 - st.progress) * FILM_SECONDS), ease: 'none',
      onComplete: () => setPlaying(false),
    });
  }, [mode, still]);

  const pause = () => {
    autoRef.current?.kill();
    tlRef.current?.pause();
    setPlaying(false);
  };

  useEffect(() => { onReady?.({ play }); }, [onReady, play]);
  useEffect(() => () => { autoRef.current?.kill(); }, []);

  const goTo = (i: number) => {
    const tl = tlRef.current;
    if (!tl) return;
    const idx = Math.max(0, Math.min(SCENES.length - 1, i));
    const time = sceneEnd(tl, idx);
    if (still || mode === 'film') { tl.seek(time); setScene(idx); return; }
    const st = stRef.current;
    if (!st) return;
    autoRef.current?.kill(); setPlaying(false);
    const top = st.start + (time / tl.duration()) * (st.end - st.start);
    const lenis = getLenis();
    if (lenis) lenis.scrollTo(top, { duration: 2.2 }); else window.scrollTo({ top, behavior: 'smooth' });
  };

  const skip = () => {
    pause();
    const after = afterId ? document.getElementById(afterId) : null;
    if (mode === 'scroll' && stRef.current) {
      const lenis = getLenis();
      if (lenis) lenis.scrollTo(stRef.current.end + 2, { immediate: true }); else window.scrollTo({ top: stRef.current.end + 2 });
    }
    else after?.scrollIntoView();
    after?.focus({ preventScroll: true });
  };

  // Phones: tap to advance, swipe right to go back.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onStageClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('a, button')) return;
    if (window.matchMedia('(pointer: coarse)').matches) goTo(scene + 1);
  };

  const captions = [1, 2, 3, 4, 5, 6, 7].map((n) => t(`story.s${n}`));
  return (
    <section ref={root} id={id} aria-roledescription="story" aria-label={t('story.label')}
      className={`relative overflow-hidden bg-night-900 text-snow ${mode === 'scroll' ? 'h-[calc(100svh-4rem)]' : 'aspect-[16/10] w-full rounded-md'}`}
      onClick={onStageClick}
      onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
      onTouchEnd={(e) => {
        const s = touch.current; touch.current = null;
        if (!s) return;
        const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
        if (dx > 60 && Math.abs(dy) < 40) goTo(scene - 1);
      }}>
      <StoryArt />
      <StoryMist />
      <p className="sr-only">{t('story.alt')}</p>
      <p className="sr-only" aria-live="polite">{t('story.scene', { n: scene + 1 })}: {captions[scene]}</p>

      {/* HUD: tonight's temperature */}
      <div className="st-hud absolute right-4 top-4 flex items-center gap-2 rounded-full border border-white/12 bg-night-900/80 px-4 py-2 sm:right-6 sm:top-6">
        <Thermometer className="h-5 w-5 text-frost-300" strokeWidth={1.75} aria-hidden />
        <span className="font-display text-xl tabular-nums"><span ref={tempRef}>9</span> °C</span>
      </div>

      {/* Scene 3: the real report UI inside her phone */}
      <div className="st-phone invisible absolute left-1/2 top-[54%] w-[min(280px,62vw)] -translate-x-1/2 -translate-y-1/2" aria-hidden>
        <div className="rounded-md border-4 border-night-600 bg-night-900 p-4 shadow-1">
          <p className="font-display text-xl">{t('story.phoneReport')}</p>
          <p className="text-sm text-snow/70">{t('story.phoneWhere')}</p>
          <div className="relative mt-4 h-20 overflow-hidden rounded-sm bg-night-700 sm:h-32">
            <div className="absolute inset-0 opacity-40" style={{ backgroundImage: 'linear-gradient(#3A5A7A 1px, transparent 1px), linear-gradient(90deg, #3A5A7A 1px, transparent 1px)', backgroundSize: '24px 24px' }} />
            <MapPin className="st-pin absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-full text-ember-500" strokeWidth={2} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {['story.phonePeople', 'story.phoneElderly', 'story.phoneNoBlanket'].map((k) => (
              <span key={k} className="st-chip rounded-full border border-ember-500/60 bg-ember-500/12 px-2 py-1 text-sm text-ember-400">{t(k)}</span>
            ))}
          </div>
          <div className="st-send btn-primary mt-4 w-full !min-h-12 !px-2 text-sm sm:text-base">{t('story.phoneSend')}</div>
          <p className="st-finding mt-2 flex items-center gap-2 text-sm text-frost-300"><Loader2 className="h-4 w-4 animate-spin" />{t('story.phoneFinding')}</p>
        </div>
      </div>

      {/* Scene 4: stylised Delhi map, NGO base to the pin */}
      <div className="st-map invisible absolute inset-0 bg-night-900" aria-hidden>
        <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" className="h-full w-full">
          <path d="M980 -20 C 940 200, 1060 330, 1000 470 S 940 760, 1040 920" stroke="#9CC9FF" strokeOpacity="0.18" strokeWidth="46" fill="none" />
          <g stroke="#3A5A7A" strokeOpacity="0.45" strokeWidth="3" fill="none">
            <path d="M0 220 H1600 M0 480 H1600 M0 720 H1600 M260 0 V900 M620 0 V900 M1240 0 V900 M120 0 L900 900 M1500 0 L700 900" />
          </g>
          <rect x="396" y="276" width="48" height="48" rx="8" fill="#0F1B33" stroke="#9CC9FF" strokeWidth="3" />
          <text x="420" y="350" textAnchor="middle" fill="#9CC9FF" fontSize="22">{t('story.ngoBase')}</text>
          <path className="st-route" pathLength={1} strokeDasharray="1" d="M420 300 C 600 300, 640 520, 820 540 S 1000 620, 1060 620" stroke="#FF8A3D" strokeWidth="8" strokeLinecap="round" fill="none" />
          <circle cx="1060" cy="620" r="30" fill="#FF8A3D" opacity="0.18" />
          <circle cx="1060" cy="620" r="12" fill="#FF8A3D" />
          <g className="st-officer-dot"><circle r="22" fill="#23C98E" opacity="0.25" /><circle r="12" fill="#23C98E" stroke="#070B18" strokeWidth="3" /></g>
        </svg>
        <div className="absolute bottom-24 right-4 rounded-full border border-white/12 bg-night-700 px-4 py-2 font-display text-xl tabular-nums sm:right-6">
          <span ref={etaRef}>{t('story.eta', { n: 8 })}</span>
        </div>
      </div>

      {/* Scene 5: the person's two choices */}
      <div className="absolute inset-x-4 top-48 mx-auto grid max-w-[560px] grid-cols-2 gap-4 sm:top-56" aria-hidden>
        <div className="st-option invisible rounded-md border border-ember-500/50 bg-night-900/90 p-4">
          <BlanketIcon className="h-8 w-8 text-ember-500" />
          <p className="mt-2 font-display text-2xl">{t('story.optBlanket')}</p>
          <p className="text-sm text-snow/75">{t('story.optBlanketSub')}</p>
        </div>
        <div className="st-option invisible rounded-md border border-frost-400/50 bg-night-900/90 p-4">
          <BedDouble className="h-8 w-8 text-frost-300" strokeWidth={1.75} />
          <p className="mt-2 font-display text-2xl">{t('story.optShelter')}</p>
          <p className="text-sm text-snow/75">{t('story.optShelterSub')}</p>
        </div>
      </div>

      {/* Scene 7: live numbers, the doorways, the call to action */}
      <div className="st-dawn-ui invisible absolute inset-x-0 top-60 mx-auto max-w-[1200px] px-4 sm:top-48 sm:px-6">
        <div className="inline-flex flex-wrap gap-8 rounded-md bg-dawn-100/85 p-4 text-ink sm:bg-transparent sm:p-0">
          <div><p className="font-display text-5xl tabular-nums sm:text-6xl">{stats ? fmtNum(stats.peopleHelpedTonight || stats.peopleHelpedWeek, L) : '—'}</p><p className="text-sm font-medium">{t(stats?.peopleHelpedTonight ? 'menu.helpedTonight' : 'home.cHelped')}</p></div>
          <div><p className="font-display text-5xl tabular-nums sm:text-6xl">{stats ? fmtNum(stats.bedsFree, L) : '—'}</p><p className="text-sm font-medium">{t('menu.bedsFree')}</p></div>
        </div>
        {mode === 'scroll' && (
          <div className="mt-6 hidden max-w-[880px] grid-cols-3 gap-4 md:grid">
            {DOORWAYS.map((d) => (
              <Link key={d.key} to={`/signin/${d.key}`} className="group rounded-md border border-ink/15 bg-dawn-100/90 p-4 text-ink hover:border-ink/40">
                <d.Icon className="h-6 w-6 text-ember-600" strokeWidth={1.75} aria-hidden />
                <p className="mt-2 font-display text-xl">{t(`door.${d.key}.name`)}</p>
                <p className="text-sm text-ink/75">{t(`door.${d.key}.role`)}</p>
              </Link>
            ))}
          </div>
        )}
        <Link to="/report" className="btn-primary mt-6 !rounded-full">{t('story.reportNow')} <ArrowRight className="h-5 w-5" strokeWidth={1.75} aria-hidden /></Link>
      </div>

      {/* Captions */}
      <div className="pointer-events-none absolute inset-x-0 top-20 mx-auto max-w-[1200px] px-4 sm:top-16 sm:px-6">
        {captions.map((c, i) => (
          <h2 key={i} className={`st-cap-${i + 1} ${still && i === scene ? '' : 'invisible'} absolute top-0 max-w-[16ch] text-4xl sm:text-6xl ${i === 6 ? 'text-ink' : ''}`}
            style={still ? { visibility: i === scene ? 'visible' : 'hidden', opacity: 1 } : undefined} aria-hidden>{c}</h2>
        ))}
      </div>

      {/* Controls */}
      <div className="absolute inset-x-0 bottom-4 mx-auto flex max-w-[1200px] flex-wrap items-center gap-2 px-4 sm:bottom-6 sm:px-6">
        {still ? (
          <>
            <button type="button" className="btn-ghost !min-h-12 !rounded-full !px-4" onClick={() => goTo(scene - 1)} disabled={scene === 0} aria-label={t('story.prev')}><ChevronLeft className="h-5 w-5" aria-hidden /></button>
            <button type="button" className="btn-ghost !min-h-12 !rounded-full !px-4" onClick={() => goTo(scene + 1)} disabled={scene === 6} aria-label={t('story.next')}><ChevronRight className="h-5 w-5" aria-hidden /></button>
          </>
        ) : playing ? (
          <button type="button" className="btn-ghost !min-h-12 !rounded-full" onClick={pause}><Pause className="h-5 w-5" strokeWidth={1.75} aria-hidden />{t('story.pause')}</button>
        ) : (
          <button type="button" className="btn-ghost !min-h-12 !rounded-full" onClick={play}><Play className="h-5 w-5" strokeWidth={1.75} aria-hidden />{mode === 'film' ? t('menu.playStory') : t('story.autoplay')}</button>
        )}
        <ol className="mx-2 flex items-center gap-1" aria-label={t('story.label')}>
          {SCENES.map((s, i) => (
            <li key={s}>
              <button type="button" onClick={() => goTo(i)} aria-label={t('story.scene', { n: i + 1 })} aria-current={i === scene ? 'step' : undefined}
                className="grid h-12 w-6 place-items-center">
                <span className={`block h-2 rounded-full transition-all duration-300 ${i === scene ? 'w-6 bg-ember-500' : 'w-2 bg-white/40'}`} />
              </button>
            </li>
          ))}
        </ol>
        {mode === 'scroll' && afterId && (
          <button type="button" className="ml-auto min-h-12 px-2 font-semibold text-snow/85 underline decoration-white/30 underline-offset-8 hover:decoration-ember-400" onClick={skip}>{t('story.skip')}</button>
        )}
      </div>
    </section>
  );
}
