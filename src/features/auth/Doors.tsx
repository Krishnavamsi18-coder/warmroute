import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Check, FileText, ScanFace, ShieldCheck, ClipboardCheck, Building2, HeartHandshake, Landmark, ShieldAlert } from 'lucide-react';
import { AuthPanel, type SessionInfo } from './AuthPanel';
import { DoorLayout } from './DoorLayout';
import { StoryArt } from '../home/story/StoryArt';
import { StoryMist } from '../home/story/StoryMist';
import { DiyaIcon } from '../../components/icons';
import { Counter, Notice, Spinner } from '../../components/ui';
import { usePublicStats } from '../../app/usePublicStats';
import { useSession, type Role } from '../../app/session';
import { client, call, type Schema } from '../../lib/api';
import { freeBeds } from '../../../shared/shelter-match';
import { fmtNum } from '../../lib/format';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where to go after sign-in: onboarding first if there's no profile yet, then `next` or the role home. */
function useDestination() {
  const [params] = useSearchParams();
  const next = params.get('next');
  return useCallback((s: SessionInfo, roleHome: string) => {
    const dest = next || roleHome;
    return s.profile ? dest : `/onboarding?next=${encodeURIComponent(dest)}`;
  }, [next]);
}

/* ───────────────────────── Raahgir: citizen ───────────────────────── */

export function CitizenDoor() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const dest = useDestination();
  const [lit, setLit] = useState(false);
  const [warm, setWarm] = useState(false);
  const onDone = useCallback((s: SessionInfo) => {
    const to = dest(s, '/home');
    if (reduced()) { nav(to, { replace: true }); return; }
    setLit(true);
    window.setTimeout(() => setWarm(true), 500);
    window.setTimeout(() => nav(to, { replace: true }), 1500);
  }, [dest, nav]);
  return (
    <div className="relative">
      <DoorLayout tone="dark" title={t('door.citizen.name')} role={t('door.citizen.role')} body={t('door.citizen.body')}
        visual={
          <div className="relative aspect-[16/10] overflow-hidden rounded-md border border-white/10" aria-hidden>
            <StoryArt />
            <StoryMist />
          </div>
        }>
        <div className="flex items-center justify-center gap-3 py-1" aria-live="polite">
          <span className={`diya-ring grid h-16 w-16 place-items-center rounded-full border ${lit ? 'is-lit border-ember-500/60' : 'border-white/15'}`}>
            <DiyaIcon lit={lit} className={`h-10 w-10 ${lit ? 'text-ember-500' : 'text-snow/50'}`} />
          </span>
          {lit && <p className="font-semibold text-ember-400">{t('door.warming')}</p>}
        </div>
        <AuthPanel variant="night" onDone={onDone} />
      </DoorLayout>
      <div className={`warm-wash pointer-events-none fixed inset-0 z-[60] ${warm ? 'is-on' : ''}`} aria-hidden />
    </div>
  );
}

/* ───────────────────────── Saathi Ops: NGO officer ───────────────────────── */

// A simplified outline of Delhi's boundary (stylised, not to scale) and the Yamuna.
const DELHI = 'M58 14 L96 10 L132 22 L150 52 L146 88 L160 118 L138 150 L104 168 L70 160 L40 140 L24 104 L30 66 Z';
const DOTS = [[70, 50], [110, 40], [126, 82], [92, 96], [60, 112], [108, 132], [80, 140], [134, 120], [50, 80], [100, 70], [76, 76], [118, 104]];

function Radar() {
  const { t, i18n } = useTranslation();
  const { stats } = usePublicStats();
  const n = stats?.officersOnDuty ?? 0;
  return (
    <div className="rounded-md border border-frost-400/30 bg-night-900 p-6" aria-label={t('door.radar')}>
      <div className="radar-live relative mx-auto aspect-square w-full max-w-[320px]">
        <svg viewBox="0 0 184 184" className="absolute inset-0 h-full w-full" aria-hidden>
          <circle cx="92" cy="92" r="88" fill="none" stroke="#9CC9FF" strokeOpacity="0.35" />
          <circle cx="92" cy="92" r="58" fill="none" stroke="#9CC9FF" strokeOpacity="0.2" />
          <circle cx="92" cy="92" r="28" fill="none" stroke="#9CC9FF" strokeOpacity="0.2" />
          <path d="M92 4 V180 M4 92 H180" stroke="#9CC9FF" strokeOpacity="0.15" />
          <path d={DELHI} fill="#9CC9FF" fillOpacity="0.05" stroke="#9CC9FF" strokeOpacity="0.6" strokeWidth="1.25" />
          <path d="M120 16 C 112 60, 128 90, 116 120 S 104 156, 112 170" stroke="#9CC9FF" strokeOpacity="0.35" strokeWidth="3" fill="none" />
          {DOTS.slice(0, Math.min(DOTS.length, n)).map(([x, y], i) => <circle key={i} className="blip" cx={x} cy={y} r="3.5" fill="#23C98E" style={{ animationDelay: `${(i * 370) % 4000}ms` }} />)}
        </svg>
        <span className="radar-sweep" />
      </div>
      <dl className="mt-6 grid grid-cols-3 gap-4 font-mono text-frost-300">
        <div><dd className="text-2xl tabular-nums">{stats ? String(n).padStart(2, '0') : '--'}</dd><dt className="text-xs text-snow/60">{t('menu.officers')}</dt></div>
        <div><dd className="text-2xl tabular-nums">{stats ? fmtNum(stats.bedsFree, i18n.language) : '--'}</dd><dt className="text-xs text-snow/60">{t('menu.bedsFree')}</dt></div>
        <div><dd className="text-2xl tabular-nums">{stats?.nightMinTempC != null ? `${fmtNum(stats.nightMinTempC, i18n.language, 1)}°` : '--'}</dd><dt className="text-xs text-snow/60">{t('menu.temp')}</dt></div>
      </dl>
    </div>
  );
}

type App = { id: string; kind: string; status: string; createdAt: string; adminNote?: string | null };

/** Applied → Documents → Face match → Approved, styled as a clearance scan. */
function Clearance({ app, onApproved }: { app: App | null; onApproved: () => void }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const steps = [
    { k: 'applied', Icon: ClipboardCheck },
    { k: 'documents', Icon: FileText },
    { k: 'face', Icon: ScanFace },
    { k: 'approved', Icon: ShieldCheck },
  ];
  // Documents and the face match run when the application is submitted; approval is a person.
  const current = !app ? 0 : app.status === 'APPROVED' ? 4 : 3;
  return (
    <section className="rounded-md border border-frost-400/30 bg-night-900 p-6" aria-labelledby="clear-title">
      <h2 id="clear-title" className="text-2xl">{t('door.officerPending')}</h2>
      <ol className="mt-6 space-y-4">
        {steps.map((s, i) => {
          const done = i < current;
          const active = i === current;
          return (
            <li key={s.k} className="flex items-center gap-4" aria-current={active ? 'step' : undefined}>
              <span className={`grid h-12 w-12 place-items-center rounded-full border ${done ? 'border-jade-500 bg-jade-500/12 text-jade-500' : active ? 'scan-pulse border-frost-400 text-frost-300' : 'border-white/15 text-snow/40'}`}>
                {done ? <Check className="h-5 w-5" strokeWidth={2} aria-hidden /> : <s.Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden />}
              </span>
              <span className={`font-mono ${done ? 'text-snow' : active ? 'text-frost-300' : 'text-snow/50'}`}>{t(`door.step.${s.k}`)}</span>
            </li>
          );
        })}
      </ol>
      {app?.status === 'REJECTED' && <div className="mt-6"><Notice tone="error">{app.adminNote || t('door.pendingBody')}</Notice></div>}
      <p className="mt-6 text-snow/75">{t('door.pendingBody')}</p>
      {!app || app.status === 'REJECTED'
        ? <button type="button" className="btn-primary mt-6 w-full" onClick={() => nav('/apply/officer')}>{t('door.applyNow')}</button>
        : app.status === 'APPROVED' && <button type="button" className="btn-primary mt-6 w-full" onClick={onApproved}>{t('door.continue')}</button>}
    </section>
  );
}

export function OfficerDoor() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const dest = useDestination();
  const s = useSession();
  const [phase, setPhase] = useState<'form' | 'loading' | 'tracker'>('form');
  const [app, setApp] = useState<App | null>(null);
  const onDone = useCallback(async (ses: SessionInfo) => {
    if (ses.groups.includes('OFFICER') || ses.groups.includes('ADMIN')) { nav(dest(ses, '/officer'), { replace: true }); return; }
    setPhase('loading');
    try {
      const o = await call<{ applications?: App[] }>(client.queries.myOverview());
      const mine = (o.applications ?? []).filter((a) => a.kind === 'OFFICER').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setApp(mine[0] ?? null);
    } catch { setApp(null); }
    setPhase('tracker');
  }, [dest, nav]);
  return (
    <div className="ops-bg">
      <DoorLayout tone="dark" title={t('door.officer.name')} role={t('door.officer.role')} body={t('door.officer.body')} visual={<Radar />}>
        {phase === 'form' && <AuthPanel variant="ops" onDone={onDone} />}
        {phase === 'loading' && <div className="py-8"><Spinner /></div>}
        {phase === 'tracker' && <Clearance app={app} onApproved={async () => { await s.refresh(true); nav('/officer', { replace: true }); }} />}
      </DoorLayout>
    </div>
  );
}

/* ───────────────────────── Partner: shelter, donor, government ───────────────────────── */

type Shelter = Schema['Shelter']['type'];

/** Split-flap digits: each digit flips when its value changes. */
function Flaps({ value, width = 3 }: { value: number; width?: number }) {
  const digits = String(Math.max(0, value)).padStart(width, ' ').split('');
  return (
    <span className="inline-flex gap-1" aria-label={String(value)}>
      {digits.map((d, i) => <span key={`${i}-${d}`} className="flap grid h-10 w-8 place-items-center rounded-sm bg-ink font-mono text-2xl text-paper" aria-hidden>{d === ' ' ? '' : d}</span>)}
    </span>
  );
}

function VacancyBoard() {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const [shelters, setShelters] = useState<Shelter[] | null>(null);
  useEffect(() => {
    if (s.loading) return;
    const sub = client.models.Shelter.observeQuery({ authMode: s.signedIn ? 'userPool' : 'identityPool' }).subscribe({
      next: ({ items }) => setShelters(items),
      error: () => setShelters((cur) => cur ?? []),
    });
    return () => sub.unsubscribe();
  }, [s.loading, s.signedIn]);
  const top = useMemo(() => (shelters ?? []).filter((x) => x.openTonight).sort((a, b) => freeBeds(b) - freeBeds(a)).slice(0, 6), [shelters]);
  const total = useMemo(() => (shelters ?? []).filter((x) => x.openTonight).reduce((a, x) => a + freeBeds(x), 0), [shelters]);
  const hi = i18n.language === 'hi';
  return (
    <div className="rounded-md border border-ink/15 bg-white p-6 shadow-1">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-xl text-ink">{t('door.vacancies')}</h2>
        <p className="font-display text-4xl tabular-nums text-ember-600" aria-live="polite">{shelters ? <Counter value={total} /> : '—'}</p>
      </div>
      <ul className="mt-6 divide-y divide-ink/10">
        {shelters == null && Array.from({ length: 4 }, (_, i) => <li key={i} className="py-2"><span className="block h-10 rounded-sm bg-ink/5" /></li>)}
        {top.map((x) => (
          <li key={x.id} className="flex items-center justify-between gap-4 py-2">
            <span className="min-w-0 truncate text-ink">{hi ? x.nameHi : x.nameEn}</span>
            <Flaps value={freeBeds(x)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

const PARTNER_ROLES: { role: Role; to: string; Icon: typeof Building2 }[] = [
  { role: 'SHELTER_MANAGER', to: '/manager', Icon: Building2 },
  { role: 'DONOR', to: '/donate', Icon: HeartHandshake },
  { role: 'AUTHORITY', to: '/authority', Icon: Landmark },
  { role: 'ADMIN', to: '/admin', Icon: ShieldAlert },
];

export function PartnerDoor() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const dest = useDestination();
  const s = useSession();
  const [choices, setChoices] = useState<typeof PARTNER_ROLES | null>(null);
  const go = useCallback((ses: SessionInfo, r: (typeof PARTNER_ROLES)[number]) => {
    ses.setActiveRole(r.role);
    nav(dest(ses, r.to), { replace: true });
  }, [dest, nav]);
  const onDone = useCallback((ses: SessionInfo) => {
    const mine = PARTNER_ROLES.filter((r) => ses.groups.includes(r.role));
    if (mine.length === 1) go(ses, mine[0]);
    else if (mine.length === 0) nav(dest(ses, '/home'), { replace: true });
    else setChoices(mine);
  }, [dest, go, nav]);
  return (
    <div className="ledger-bg bg-paper text-ink">
      <DoorLayout tone="light" title={t('door.partner.name')} role={t('door.partner.role')} body={t('door.partner.body')} visual={<VacancyBoard />}>
        {!choices && <AuthPanel variant="ledger" onDone={onDone} />}
        {choices && (
          <section className="rounded-md border border-ink/15 bg-white p-6" aria-labelledby="pick-title">
            <h2 id="pick-title" className="text-2xl">{t('door.pickPartner')}</h2>
            <ul className="mt-6 grid gap-2">
              {choices.map((r) => (
                <li key={r.role}>
                  <button type="button" className="flex min-h-16 w-full items-center gap-4 rounded-md border border-ink/15 px-4 text-left hover:border-ember-600" onClick={() => go(s, r)}>
                    <r.Icon className="h-6 w-6 text-ember-600" strokeWidth={1.75} aria-hidden />
                    <span className="font-semibold">{t(`roles.${r.role}`)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </DoorLayout>
    </div>
  );
}
