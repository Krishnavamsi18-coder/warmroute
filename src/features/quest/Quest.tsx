import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Crown, Lock, Snowflake, Volume2, VolumeX, Check } from 'lucide-react';
import { client, call } from '../../lib/api';
import { fmtNum } from '../../lib/format';
import { useSession } from '../../app/session';
import { useOverview, useSystemState } from '../../app/useOverview';
import { Notice, Section, Skeleton } from '../../components/ui';
import { BlanketIcon } from '../../components/icons';
import { coldMultiplier, officerTitles } from '../../../shared/points';
import { BADGES, earnedBadges, levelFor, nightOf, quests, questKey, rankFor, RANKS, streak, type Quest as QuestT, type QuestReward, type RankId } from '../../../shared/quest';
import { RankEmblem } from './Emblems';
import { SkyMap, type Sky } from './SkyMap';

interface League { rows: { mohalla: string; warmthIndex: number; helps: number; blankets: number; activeUsers: number }[] }

const OPENED_KEY = 'warmroute.chests';
const REVEALED_KEY = 'warmroute.revealed';
const RANK_KEY = 'warmroute.rankSeen';
const SOUND_KEY = 'warmroute.sound';
const readSet = (k: string) => new Set<string>(JSON.parse(localStorage.getItem(k) ?? '[]'));
const writeSet = (k: string, s: Set<string>) => localStorage.setItem(k, JSON.stringify([...s]));

/** /quest — the game-style rewards screen. Everything shown is derived from verified rewards. */
export function Quest() {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const L = i18n.language;
  const state = useSystemState();
  const { data: overview } = useOverview();
  const [sky, setSky] = useState<Sky | null>(null);
  const [league, setLeague] = useState<League | null>(null);
  const [error, setError] = useState(false);
  const [opened, setOpened] = useState(() => readSet(OPENED_KEY));
  const [chest, setChest] = useState<{ q: QuestT; badge: string | null } | null>(null);
  const [levelUp, setLevelUp] = useState<RankId | null>(null);
  const [sound, setSound] = useState(() => localStorage.getItem(SOUND_KEY) === 'on');

  useEffect(() => {
    call<Sky>(client.queries.nightSky()).then(setSky).catch(() => setError(true));
    call<League>(client.queries.leagues()).then(setLeague).catch(() => setLeague({ rows: [] }));
  }, []);

  const rewards: QuestReward[] = useMemo(() => (sky?.stars ?? []).map((x) => ({ date: x.date, kind: x.kind, points: x.points, zone: x.zone, temp: x.temp })), [sky]);
  const role = s.activeRole === 'OFFICER' ? 'OFFICER' : s.activeRole === 'DONOR' ? 'DONOR' : 'CITIZEN';
  const points = sky?.points ?? 0;
  const rank = rankFor(points);
  const officer = overview?.officer ? { jobs: overview.officer.jobsCompleted ?? 0, coldJobs: overview.officer.coldJobs ?? 0 } : undefined;
  const earned = useMemo(() => earnedBadges(rewards, points, officer), [rewards, points, officer?.jobs, officer?.coldJobs]); // eslint-disable-line react-hooks/exhaustive-deps
  const board = useMemo(() => quests(rewards, role), [rewards, role]);
  const st = useMemo(() => streak(rewards), [rewards]);
  const frozen = sky?.tier === 'low';
  const mult = coldMultiplier(state?.nightMinTempC);

  // Level-up moment: once per session, only when the rank is higher than the last one seen.
  useEffect(() => {
    if (!sky) return;
    const seen = Number(localStorage.getItem(RANK_KEY) ?? -1);
    if (seen >= 0 && rank.index > seen && !sessionStorage.getItem('warmroute.levelUpShown')) {
      setLevelUp(rank.rank);
      sessionStorage.setItem('warmroute.levelUpShown', '1');
    }
    localStorage.setItem(RANK_KEY, String(Math.max(seen, rank.index)));
  }, [sky, rank.index, rank.rank]);

  const openChest = useCallback((q: QuestT) => {
    const revealed = readSet(REVEALED_KEY);
    const badge = BADGES.map((b) => b.id).find((id) => earned.has(id) && !revealed.has(id)) ?? null;
    if (badge) { revealed.add(badge); writeSet(REVEALED_KEY, revealed); }
    const next = new Set(opened); next.add(questKey(q)); writeSet(OPENED_KEY, next); setOpened(next);
    setChest({ q, badge });
  }, [earned, opened]);

  if (error) return <Section className="py-12"><Notice tone="error">{t('quest.loadError')}</Notice></Section>;
  return (
    <main className="pb-24">
      <Section className="py-8">
        <h1 className="text-5xl sm:text-6xl">{t('quest.title')}</h1>
        <p className="mt-2 max-w-[56ch] text-lg text-snow/75">{t('quest.sub')}</p>
      </Section>

      <Section className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <PlayerCard name={s.name ?? ''} points={points} loading={!sky} frozen={frozen} />
        <StreakCard st={st} loading={!sky} />
      </Section>

      {state?.coldNightMode && (
        <Section className="mt-6">
          <div className="flex items-center gap-4 rounded-md border border-frost-400/40 bg-frost-400/8 p-4" role="status">
            <Snowflake className="h-6 w-6 shrink-0 text-frost-300" strokeWidth={1.75} aria-hidden />
            <div>
              <p className="font-display text-2xl text-frost-300">{t('quest.coldNight', { x: fmtNum(mult, L, 1) })}</p>
              <p className="text-sm text-snow/75">{t('quest.coldNightSub', { x: fmtNum(mult, L, 1), t: fmtNum(state.nightMinTempC ?? 0, L, 1) })}</p>
            </div>
          </div>
        </Section>
      )}

      <Section className="mt-12" labelledBy="board-title">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="board-title" className="text-3xl">{t('quest.board')}</h2>
          <button type="button" className="btn-ghost !min-h-12 !rounded-full !px-4 text-sm" aria-pressed={sound}
            onClick={() => { const v = !sound; setSound(v); localStorage.setItem(SOUND_KEY, v ? 'on' : 'off'); }}>
            {sound ? <Volume2 className="h-5 w-5" strokeWidth={1.75} aria-hidden /> : <VolumeX className="h-5 w-5" strokeWidth={1.75} aria-hidden />}{t('quest.sound')}
          </button>
        </div>
        {!sky ? <div className="mt-6 grid gap-4 sm:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40" />)}</div> : (
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {board.map((q) => <QuestCard key={q.id} q={q} opened={opened.has(questKey(q))} onOpen={() => openChest(q)} />)}
          </ul>
        )}
        <p className="mt-4 text-sm text-snow/60">{t('quest.integrity')}</p>
      </Section>

      <Section className="mt-12" labelledBy="badges-title">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h2 id="badges-title" className="text-3xl">{t('quest.collection')}</h2>
          <p className="text-snow/70">{t('quest.collected', { n: earned.size, total: BADGES.length })}</p>
        </div>
        <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {BADGES.map((b) => <BadgeCard key={b.id} id={b.id} rarity={b.rarity} earned={earned.has(b.id)} />)}
        </ul>
      </Section>

      {s.groups.includes('OFFICER') && overview?.officer && (
        <Section className="mt-12"><Patrol jobs={overview.officer.jobsCompleted ?? 0} coldJobs={overview.officer.coldJobs ?? 0} tonight={rewards.filter((r) => r.kind === 'officer_job' && nightOf(r.date) === nightOf(Date.now())).length} /></Section>
      )}

      <Section className="mt-12" labelledBy="sky-title">
        <h2 id="sky-title" className="text-3xl">{t('quest.sky')}</h2>
        <p className="mt-2 text-snow/75">{t('quest.skySub')}</p>
        <div className="mt-6">{sky ? <SkyMap sky={sky} /> : <Skeleton className="aspect-[1000/640] w-full" />}</div>
      </Section>

      <Section className="mt-12" labelledBy="league-title">
        <h2 id="league-title" className="text-3xl">{t('quest.league')}</h2>
        <p className="mt-2 max-w-[64ch] text-snow/75">{t('quest.leagueSub')}</p>
        <ol className="mt-6 divide-y divide-white/8 rounded-md border border-white/10 bg-night-700">
          {!league && [0, 1, 2].map((i) => <li key={i} className="p-4"><Skeleton className="h-6" /></li>)}
          {league?.rows.slice(0, 10).map((r, i) => (
            <li key={r.mohalla} className="flex min-h-16 items-center gap-4 px-4">
              <span className="w-8 tabular-nums text-snow/60">{i + 1}</span>
              <span className="flex flex-1 items-center gap-2 font-semibold">{r.mohalla}{i === 0 && <Crown className="h-5 w-5 text-ember-500" strokeWidth={1.75} aria-label={t('quest.crown')} />}</span>
              <span className="hidden text-sm text-snow/60 sm:inline">{t('sky.helps', { n: r.helps })}</span>
              <span className="font-display text-xl tabular-nums text-ember-400">{fmtNum(r.warmthIndex, L, 2)}</span>
            </li>
          ))}
          {league && league.rows.length === 0 && <li className="p-4 text-snow/60">{t('sky.leagueEmpty')}</li>}
        </ol>
      </Section>

      {chest && <ChestOverlay badge={chest.badge} sound={sound} onClose={() => setChest(null)} />}
      {levelUp && <LevelUp rank={levelUp} onClose={() => setLevelUp(null)} />}
    </main>
  );
}

function PlayerCard({ name, points, loading, frozen }: { name: string; points: number; loading: boolean; frozen: boolean }) {
  const { t, i18n } = useTranslation();
  const r = rankFor(points);
  const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || 'W';
  return (
    <section className="rounded-md border border-white/10 bg-night-700 p-6" aria-label={t('quest.title')}>
      <div className="flex items-center gap-4">
        <div className="relative h-24 w-24 shrink-0">
          <div className="grid h-24 w-24 place-items-center rounded-full border-2 border-ember-500 bg-night-900 font-display text-3xl" style={{ boxShadow: 'var(--glow-ember)' }}>{initials}</div>
          <RankEmblem rank={r.rank} className="absolute -bottom-2 -right-2 h-12 w-12" />
        </div>
        <div className="min-w-0">
          <p className="truncate font-display text-2xl">{name}</p>
          {loading ? <Skeleton className="mt-2 h-5 w-40" /> : (
            <p className="text-snow/75">{t('quest.level', { n: levelFor(points) })} · <span className="text-ember-400">{t(`quest.rank.${r.rank}`)}</span> — {t(`quest.rankSub.${r.rank}`)}</p>
          )}
        </div>
      </div>
      {/* XP as a thermometer: the bulb and tube fill with ember */}
      <div className="mt-6 flex items-center gap-2" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(r.progress * 100)} aria-label={t('quest.points')}>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 border-white/20 bg-ember-500" />
        <span className="relative -ml-3 h-6 flex-1 overflow-hidden rounded-r-full border-2 border-l-0 border-white/20 bg-night-900">
          <span className="absolute inset-y-0 left-0 rounded-r-full bg-[linear-gradient(90deg,#F06A1F,#FF8A3D)] transition-[width] duration-1000" style={{ width: `${loading ? 0 : Math.max(4, r.progress * 100)}%` }} />
          {[0.25, 0.5, 0.75].map((x) => <span key={x} className="absolute inset-y-1 w-px bg-white/20" style={{ left: `${x * 100}%` }} />)}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap justify-between gap-2 text-sm">
        <span><span className="font-display text-xl tabular-nums text-ember-400">{fmtNum(points, i18n.language)}</span> <span className="text-snow/70">{t('quest.points')}</span></span>
        <span className="text-snow/70">{r.next ? t('quest.toNext', { n: fmtNum(r.toNext, i18n.language), rank: t(`quest.rank.${r.next}`) }) : t('quest.maxRank')}</span>
      </div>
      {frozen && <div className="mt-4"><Notice tone="warn">{t('quest.frozen')}</Notice></div>}
      <ol className="mt-6 flex justify-between" aria-hidden>
        {RANKS.map((x, i) => <li key={x.id} className={i <= r.index ? '' : 'opacity-30 grayscale'}><RankEmblem rank={x.id} className="h-10 w-10" /></li>)}
      </ol>
    </section>
  );
}

function StreakCard({ st, loading }: { st: ReturnType<typeof streak>; loading: boolean }) {
  const { t } = useTranslation();
  const size = Math.min(1.6, 0.8 + st.current * 0.12);
  return (
    <section className="flex flex-col rounded-md border border-white/10 bg-night-700 p-6" aria-labelledby="streak-title">
      <h2 id="streak-title" className="text-xl">{t('quest.streak')}</h2>
      <div className="flex flex-1 items-center gap-6 py-4">
        <svg viewBox="0 0 64 80" className="h-24 w-20 shrink-0" style={{ transform: `scale(${size})`, transformOrigin: 'center bottom' }} aria-hidden>
          <path className={st.current ? 'streak-flame' : ''} d="M32 4c12 16 20 26 20 40a20 20 0 0 1-40 0c0-8 4-14 8-18 1 6 4 10 8 12-2-12 0-24 4-34z" fill={st.current ? '#FF8A3D' : '#3A5A7A'} />
          <path d="M32 40c6 7 9 11 9 17a9 9 0 0 1-18 0c0-6 4-10 9-17z" fill={st.current ? '#FFD9B8' : '#1A2B4A'} />
        </svg>
        <div>
          {loading ? <Skeleton className="h-10 w-24" /> : <p className="font-display text-4xl">{t('quest.streakNights', { count: st.current })}</p>}
          <p className="text-snow/70">{t('quest.streakBest', { n: st.best })}{st.helpedTonight ? ` · ${t('quest.helpedTonight')}` : ''}</p>
        </div>
      </div>
      <div className="flex items-center gap-2 text-frost-300">
        {Array.from({ length: 2 }, (_, i) => <Snowflake key={i} className={`h-5 w-5 ${i < st.tokens - st.tokensUsed ? '' : 'opacity-25'}`} strokeWidth={1.75} aria-hidden />)}
        <span className="text-sm">{t('quest.freeze', { n: st.tokens - st.tokensUsed })}</span>
      </div>
      <p className="mt-2 text-sm text-snow/60">{t('quest.freezeHow')}</p>
    </section>
  );
}

function QuestCard({ q, opened, onOpen }: { q: QuestT; opened: boolean; onOpen: () => void }) {
  const { t, i18n } = useTranslation();
  const r = 26, c = 2 * Math.PI * r, frac = q.progress / q.target;
  return (
    <li className={`flex flex-col gap-4 rounded-md border p-6 ${q.done ? 'border-ember-500/50 bg-night-700' : 'border-white/10 bg-night-700'}`}>
      <div className="flex items-center gap-4">
        <div className="relative grid h-16 w-16 shrink-0 place-items-center">
          <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90" aria-hidden>
            <circle cx="32" cy="32" r={r} stroke="rgba(255,255,255,.12)" strokeWidth="6" fill="none" />
            <circle cx="32" cy="32" r={r} stroke={q.done ? '#23C98E' : '#FF8A3D'} strokeWidth="6" fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} style={{ transition: 'stroke-dashoffset 1s var(--ease-enter)' }} />
          </svg>
          {q.done ? <Check className="h-6 w-6 text-jade-500" strokeWidth={2} aria-hidden /> : <span className="font-display text-lg tabular-nums">{fmtNum(q.progress, i18n.language)}/{fmtNum(q.target, i18n.language)}</span>}
        </div>
        <div>
          <p className="text-sm text-frost-300">{q.period === 'night' ? t('quest.tonight') : t('quest.thisWeek')}</p>
          <p className="font-semibold">{t(`quest.q.${q.id}`)}</p>
        </div>
      </div>
      {q.done && !opened && <button type="button" className="btn-primary" onClick={onOpen}><BlanketIcon className="h-5 w-5" />{t('quest.openChest')}</button>}
      {q.done && opened && <p className="flex min-h-12 items-center gap-2 text-sm text-snow/60"><Check className="h-4 w-4" aria-hidden />{t('quest.chestOpened')}</p>}
      {!q.done && <p className="flex min-h-12 items-center gap-2 text-sm text-snow/60"><Lock className="h-4 w-4" strokeWidth={1.75} aria-hidden />{t('quest.chestLocked')}</p>}
    </li>
  );
}

const RARITY_FRAME: Record<string, string> = {
  common: 'border-white/20',
  rare: 'border-frost-400/60',
  epic: 'border-ember-500/60',
  legendary: 'border-ember-500 holo',
};

function BadgeArt({ id }: { id: string }) {
  const rank: RankId = id === 'suraj' || id === 'dilli_ki_dhoop' ? 'suraj' : id === 'thand_ka_prahari' || id === 'week_of_warmth' || id === 'mohalla_hero' ? 'alaav' : id === 'raat_ka_saathi' || id === 'cold_hands' || id === 'night_owl' ? 'mashaal' : id === 'pehla_kadam' ? 'diya' : 'chingari';
  return <RankEmblem rank={rank} className="h-16 w-16" />;
}

function BadgeCard({ id, rarity, earned }: { id: string; rarity: string; earned: boolean }) {
  const { t } = useTranslation();
  return (
    <li className={`badge-card relative flex flex-col items-center gap-2 overflow-hidden rounded-md border-2 bg-night-700 p-4 text-center ${RARITY_FRAME[rarity]} ${earned ? '' : 'opacity-50 grayscale'}`}
      onPointerMove={(e) => { if (rarity !== 'legendary') return; const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`); e.currentTarget.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`); }}>
      <BadgeArt id={id} />
      <p className="font-semibold leading-tight">{t(`quest.badge.${id}.name`)}</p>
      <p className="text-xs text-snow/60">{earned ? t(`quest.rarity.${rarity}`) : <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" aria-hidden />{t(`quest.badge.${id}.how`)}</span>}</p>
      {earned && <span className="sr-only">{t(`quest.badge.${id}.how`)}</span>}
    </li>
  );
}

function Patrol({ jobs, coldJobs, tonight }: { jobs: number; coldJobs: number; tonight: number }) {
  const { t, i18n } = useTranslation();
  const titles = officerTitles(jobs, coldJobs);
  const combo = Math.min(5, tonight);
  return (
    <section className="rounded-md border border-frost-400/30 bg-night-900 p-6" aria-labelledby="patrol-title">
      <h2 id="patrol-title" className="text-3xl">{t('quest.patrol')}</h2>
      <p className="mt-2 text-snow/75">{t('quest.patrolSub')}</p>
      <div className="mt-6 grid gap-6 sm:grid-cols-3">
        <div>
          <p className="font-display text-4xl text-frost-300">{t('quest.combo', { n: Math.max(1, combo) })}</p>
          <div className="mt-2 flex gap-1" aria-hidden>{Array.from({ length: 5 }, (_, i) => <span key={i} className={`h-3 flex-1 rounded-full ${i < combo ? 'bg-frost-300' : 'bg-white/10'}`} />)}</div>
        </div>
        <div><p className="font-display text-4xl tabular-nums">{fmtNum(jobs, i18n.language)}</p><p className="text-sm text-snow/70">{t('quest.jobs')}</p></div>
        <div><p className="font-display text-4xl tabular-nums">{fmtNum(coldJobs, i18n.language)}</p><p className="text-sm text-snow/70">{t('quest.coldJobs')}</p></div>
      </div>
      <h3 className="mt-6 text-lg">{t('quest.titles')}</h3>
      <ul className="mt-2 flex flex-wrap gap-2">
        {titles.length === 0 && <li className="text-snow/60">{t('quest.noTitles')}</li>}
        {titles.map((x) => <li key={x} className="rounded-full border border-frost-400/40 px-4 py-1 text-frost-300">{t(`titles.${x}`)}</li>)}
      </ul>
    </section>
  );
}

function chime() {
  try {
    const ctx = new AudioContext();
    [523.25, 659.25, 783.99].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + i * 0.09 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.09 + 0.5);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + i * 0.09); o.stop(ctx.currentTime + i * 0.09 + 0.55);
    });
  } catch { /* audio not available */ }
}

/** Kambal Chest: shake, lid opens, one confetti burst, a badge card flips in. */
function ChestOverlay({ badge, sound, onClose }: { badge: string | null; sound: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [stage, setStage] = useState<'shake' | 'open' | 'card'>('shake');
  const rarity = BADGES.find((b) => b.id === badge)?.rarity ?? 'common';
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { setStage('card'); return; }
    const a = window.setTimeout(() => setStage('open'), 320);
    const b = window.setTimeout(async () => {
      setStage('card');
      if (sound) chime();
      const confetti = (await import('canvas-confetti')).default;
      void confetti({ particleCount: 90, spread: 70, startVelocity: 38, origin: { y: 0.55 }, colors: ['#FF8A3D', '#F06A1F', '#FFD9B8', '#9CC9FF'], disableForReducedMotion: true });
    }, 700);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => { clearTimeout(a); clearTimeout(b); window.removeEventListener('keydown', onKey); };
  }, [sound, onClose]);
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-night-900/90 p-6" role="dialog" aria-modal="true" aria-label={t('quest.openChest')}>
      <div className="flex flex-col items-center gap-6">
        {stage !== 'card' ? (
          <svg viewBox="0 0 120 100" className={`h-40 w-48 ${stage === 'shake' ? 'chest-shake' : ''}`} aria-hidden>
            <rect x="14" y="44" width="92" height="50" rx="8" fill="#8B5A2B" />
            <rect x="14" y="60" width="92" height="8" fill="#F06A1F" />
            <g className={stage === 'open' ? 'chest-lid-open' : ''} style={{ transformOrigin: '14px 44px' }}>
              <path d="M14 44 Q14 18 60 18 Q106 18 106 44 Z" fill="#A86B34" />
              <rect x="54" y="36" width="12" height="14" rx="3" fill="#FFD9B8" />
            </g>
            {stage === 'open' && <ellipse cx="60" cy="44" rx="40" ry="10" fill="#FFD9B8" opacity="0.6" />}
          </svg>
        ) : (
          <div className={`badge-flip flex w-64 flex-col items-center gap-4 rounded-md border-2 bg-night-700 p-6 text-center ${RARITY_FRAME[rarity]}`}>
            <p className="text-sm text-frost-300">{badge ? t('quest.youFound') : t('quest.chestOpened')}</p>
            {badge ? <BadgeArt id={badge} /> : <BlanketIcon className="h-16 w-16 text-ember-500" />}
            <p className="font-display text-2xl">{badge ? t(`quest.badge.${badge}.name`) : t('home.slogan1')}</p>
            {badge && <p className="text-sm text-snow/70">{t(`quest.rarity.${rarity}`)} · {t(`quest.badge.${badge}.how`)}</p>}
          </div>
        )}
        <button type="button" className="btn-primary" onClick={onClose} autoFocus>{t('quest.continue')}</button>
      </div>
    </div>
  );
}

function LevelUp({ rank, onClose }: { rank: RankId; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-night-900/95 p-6" role="dialog" aria-modal="true" aria-labelledby="levelup-title">
      <div className="flex flex-col items-center gap-6 text-center">
        <p className="text-frost-300">{t('quest.levelUp')}</p>
        <RankEmblem rank={rank} className="stamp-in h-40 w-40" />
        <h2 id="levelup-title" className="text-6xl">{t(`quest.rank.${rank}`, { lng: 'en' })}</h2>
        <p className="font-display text-4xl" lang="hi">{t(`quest.rank.${rank}`, { lng: 'hi' })}</p>
        <p className="text-snow/75">{t(`quest.rankSub.${rank}`)}</p>
        <button type="button" className="btn-primary" onClick={onClose} autoFocus>{t('quest.continue')}</button>
      </div>
    </div>
  );
}
