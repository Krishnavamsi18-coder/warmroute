import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../app/session';
import { useOverview } from '../../app/useOverview';
import { client, call } from '../../lib/api';
import { fmtNum, relMinutes } from '../../lib/format';
import { EmergencyBar } from '../../components/EmergencyBar';
import { QuoteCard, Skeleton, Notice } from '../../components/ui';
import { freeBeds } from '../../../shared/shelter-match';

type Shelter = { id: string; nameEn: string; nameHi: string; area?: string | null; bedsTotal: number; bedsOccupied: number; bedsHeld: number; openTonight?: boolean | null; category?: string | null };
interface League { rows: { mohalla: string; warmthIndex: number; helps: number }[]; goals: { area: string; target: number; done: number; titleEn: string; titleHi: string }[] }

export function Home() {
  const s = useSession();
  switch (s.activeRole) {
    case 'OFFICER': return <Navigate to="/officer" replace />;
    case 'SHELTER_MANAGER': return <Navigate to="/manager" replace />;
    case 'DONOR': return <Navigate to="/donate" replace />;
    case 'AUTHORITY': return <Navigate to="/authority" replace />;
    case 'ADMIN': return <Navigate to="/admin" replace />;
    default: return <CitizenHome />;
  }
}

const STATUS_TONE: Record<string, string> = { ASSIGNED: 'text-ok-500', EN_ROUTE: 'text-ok-500', ARRIVED: 'text-ok-500', ESCALATED: 'text-ember-400', OFFERED: 'text-frost-300', PRECONFIRM: 'text-frost-300', NEW: 'text-frost-300' };

function CitizenHome() {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const { data } = useOverview(20000);
  const [shelters, setShelters] = useState<Shelter[] | null>(null);
  const [league, setLeague] = useState<League | null>(null);
  const L = i18n.language;
  const hi = L === 'hi';

  useEffect(() => {
    const sub = client.models.Shelter.observeQuery().subscribe({
      next: ({ items }) => {
        setShelters(items as Shelter[]);
        try { localStorage.setItem('warmroute.shelters', JSON.stringify({ at: Date.now(), items: (items as Shelter[]).filter((x) => x.openTonight).map((x) => ({ nameEn: x.nameEn, nameHi: x.nameHi, free: freeBeds(x) })) })); } catch { /* storage full */ }
      },
      error: () => setShelters((cur) => cur ?? []),
    });
    call<League>(client.queries.leagues()).then(setLeague).catch(() => setLeague(null));
    return () => sub.unsubscribe();
  }, []);

  const open = (shelters ?? []).filter((x) => x.openTonight && freeBeds(x) > 0).sort((a, b) => freeBeds(b) - freeBeds(a)).slice(0, 4);
  const myMohalla = (s.profile?.mohalla as string | undefined) ?? null;
  const myRow = league?.rows.find((r) => r.mohalla === myMohalla);
  const rank = myRow ? league!.rows.indexOf(myRow) + 1 : null;
  const pendingApp = data?.applications?.find((a) => a.status === 'PENDING');
  const tier = data?.trust?.priorityTier;

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 space-y-8">
      <div>
        <p className="text-frost-300 font-semibold">
          {data?.state?.nightMinTempC != null ? t('home.tonight', { temp: fmtNum(data.state.nightMinTempC, L, 1) }) : t('home.greetingShort')}
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight">{t('home.greeting', { name: s.name ?? '' })}</h1>
      </div>

      {pendingApp && <Notice tone="info">{t('home.appPending', { role: t(`roles.${pendingApp.kind}`) })}</Notice>}
      {tier === 'low' && <Notice tone="warn">{t('home.lowTier')} <Link to="/trust" className="underline">{t('home.lowTierLink')}</Link></Notice>}

      <section className="grid gap-8 md:grid-cols-[auto_1fr] items-center">
        <Link to="/report" className="lantern mx-auto grid place-items-center text-center h-60 w-60 rounded-full bg-[radial-gradient(circle_at_50%_40%,#FDE68A_0%,#F59E0B_38%,#F97316_70%,#9A3412_100%)] text-night-950">
          <span className="px-7 text-[1.45rem] font-extrabold leading-tight">{t('home.reportCta')}</span>
        </Link>
        <div className="space-y-4">
          <EmergencyBar />
          {(data?.openReports ?? []).length > 0 && (
            <div className="space-y-2">
              <h2 className="font-bold">{t('home.yourOpen')}</h2>
              {data!.openReports!.map((r) => (
                <Link key={r.id} to={`/report/${r.id}`} className="flex items-center justify-between gap-3 rounded-[14px] border border-white/10 bg-night-800/70 px-4 min-h-14">
                  <span className="truncate">{r.landmark}</span>
                  <span className={`text-sm font-semibold shrink-0 ${STATUS_TONE[r.status] ?? 'text-paper/70'}`}>{t(`status.${r.status}`)}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      <section>
        <div className="flex items-end justify-between">
          <h2 className="text-xl font-bold">{t('home.openShelters')}</h2>
          <Link to="/live" className="text-ember-400 min-h-12 grid place-items-center">{t('home.seeAll')}</Link>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {shelters === null && [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}
          {open.map((x) => (
            <div key={x.id} className="rounded-[14px] border border-white/8 bg-night-800/60 px-4 py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold truncate">{hi ? x.nameHi : x.nameEn}</p>
                <p className="text-sm text-paper/60">{t(`category.${x.category ?? 'men'}`)}</p>
              </div>
              <p className="text-right shrink-0"><span className="text-2xl font-extrabold text-ok-500 tabular-nums">{fmtNum(freeBeds(x), L)}</span><span className="block text-xs text-paper/60">{t('home.freeBeds')}</span></p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <Link to="/sky" className="relative overflow-hidden rounded-[20px] border border-white/10 p-5 bg-[radial-gradient(80%_80%_at_80%_10%,#1e3a5f,transparent),#0A1222] min-h-40">
          <SkyDots n={Math.min(40, data?.trust?.verifiedTotal ?? 0)} />
          <p className="relative text-frost-300 font-semibold">{t('home.skyTitle')}</p>
          <p className="relative mt-1 text-3xl font-extrabold tabular-nums">{fmtNum(data?.trust?.warmthPoints ?? 0, L)} <span className="text-base font-semibold text-paper/70">{t('home.points')}</span></p>
          <p className="relative text-paper/70">{t('home.skyBody', { n: data?.trust?.verifiedTotal ?? 0 })}</p>
        </Link>
        <div className="rounded-[20px] border border-white/10 p-5 bg-night-800/60">
          <p className="text-ember-400 font-semibold">{t('home.leagueTitle')}</p>
          {myMohalla ? (
            <p className="mt-1 text-paper/85">{rank ? t('home.leagueRank', { mohalla: myMohalla, rank, total: league!.rows.length }) : t('home.leagueNone', { mohalla: myMohalla })}</p>
          ) : (
            <p className="mt-1 text-paper/75">{t('home.leaguePick')} <Link className="underline" to="/me">{t('home.leaguePickLink')}</Link></p>
          )}
          {league?.goals[0] && <GoalBar goal={league.goals[0]} />}
        </div>
      </section>

      <QuoteCard seed={data?.state?.quoteOfTheDayId} tempC={data?.state?.nightMinTempC ?? null} />

      {(data?.recentReports ?? []).filter((r) => !['NEW', 'OFFERED', 'ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'ESCALATED', 'PRECONFIRM'].includes(r.status)).length > 0 && (
        <section>
          <h2 className="text-xl font-bold">{t('home.history')}</h2>
          <ul className="mt-3 divide-y divide-white/5">
            {data!.recentReports!.filter((r) => !['NEW', 'OFFERED', 'ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'ESCALATED', 'PRECONFIRM'].includes(r.status)).map((r) => (
              <li key={r.id}>
                <Link to={`/report/${r.id}`} className="flex justify-between gap-3 min-h-14 items-center">
                  <span className="truncate">{r.landmark}</span>
                  <span className="text-sm text-paper/60 shrink-0">{t(`status.${r.status}`)} · {relMinutes(r.createdAt, L)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

function SkyDots({ n }: { n: number }) {
  return (
    <svg aria-hidden className="absolute inset-0 h-full w-full opacity-80">
      {Array.from({ length: Math.max(n, 6) }, (_, i) => (
        <circle key={i} cx={`${(i * 37 + 11) % 100}%`} cy={`${(i * 53 + 17) % 100}%`} r={i < n ? 2.2 : 1} fill={i < n ? '#FDE68A' : 'rgba(147,197,253,.35)'} />
      ))}
    </svg>
  );
}

export function GoalBar({ goal }: { goal: { target: number; done: number; titleEn: string; titleHi: string } }) {
  const { i18n } = useTranslation();
  const pct = Math.min(100, Math.round((goal.done / goal.target) * 100));
  return (
    <div className="mt-4">
      <p className="text-sm text-paper/80">{i18n.language === 'hi' ? goal.titleHi : goal.titleEn}</p>
      <div className="mt-2 h-3 rounded-full bg-night-600 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={goal.target} aria-valuenow={goal.done}>
        <div className="h-full rounded-full bg-linear-to-r from-ember-500 to-ember-600" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-xs text-paper/60 tabular-nums">{fmtNum(goal.done, i18n.language)} / {fmtNum(goal.target, i18n.language)}</p>
    </div>
  );
}
