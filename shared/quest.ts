/**
 * Warmth Quest: ranks, quests, streaks and badges, derived only from verified rewards
 * (points are never granted here — the server awards them for verified actions).
 */
export interface QuestReward { date: string; kind: string; points: number; zone?: string | null; temp?: number | null }

export const RANKS = [
  { id: 'chingari', min: 0 },
  { id: 'diya', min: 50 },
  { id: 'mashaal', min: 150 },
  { id: 'alaav', min: 400 },
  { id: 'suraj', min: 1000 },
] as const;
export type RankId = (typeof RANKS)[number]['id'];

export function rankFor(points: number) {
  let i = 0;
  RANKS.forEach((r, k) => { if (points >= r.min) i = k; });
  const cur = RANKS[i];
  const next = RANKS[i + 1] ?? null;
  const progress = next ? (points - cur.min) / (next.min - cur.min) : 1;
  return { rank: cur.id as RankId, index: i, next: next?.id ?? null, toNext: next ? next.min - points : 0, progress: Math.max(0, Math.min(1, progress)) };
}

/** Level: one every 25 points early on, slowing later (sqrt curve). */
export const levelFor = (points: number) => 1 + Math.floor(Math.sqrt(Math.max(0, points) / 6));

/** The IST "night" a timestamp belongs to: anything before noon counts as the previous night. */
export function nightOf(iso: string | number | Date): string {
  const d = new Date(new Date(iso).getTime() + 5.5 * 3600_000 - 12 * 3600_000);
  return d.toISOString().slice(0, 10);
}
const dayBefore = (night: string) => new Date(new Date(`${night}T00:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);

const HELP_KINDS = ['verified_report', 'handover_code', 'officer_job'];

/** Consecutive nights with a verified help, ending tonight or last night. Freeze tokens bridge single missed nights. */
export function streak(rewards: QuestReward[], now = Date.now()) {
  const nights = new Set(rewards.filter((r) => HELP_KINDS.includes(r.kind)).map((r) => nightOf(r.date)));
  const sorted = [...nights].sort();
  // Best run (no freezes) earns freeze tokens: one per full week, at most two.
  let best = 0, run = 0, prev: string | null = null;
  for (const n of sorted) { run = prev && dayBefore(n) === prev ? run + 1 : 1; best = Math.max(best, run); prev = n; }
  const tokens = Math.min(2, Math.floor(best / 7));
  let night = nightOf(now);
  if (!nights.has(night)) night = dayBefore(night);
  let current = 0, used = 0;
  for (let guard = 0; guard < 400; guard++) {
    if (nights.has(night)) current++;
    else if (current > 0 && used < tokens) used++;
    else break;
    night = dayBefore(night);
  }
  return { current, best, tokens, tokensUsed: used, helpedTonight: nights.has(nightOf(now)) };
}

export interface Quest { id: string; period: 'night' | 'week'; target: number; progress: number; done: boolean; roles: string[] }

/** Nightly and weekly missions. Progress comes from verified rewards only. */
export function quests(rewards: QuestReward[], role: string, now = Date.now()): Quest[] {
  const tonight = nightOf(now);
  const weekAgo = now - 7 * 86_400_000;
  const tonightR = rewards.filter((r) => nightOf(r.date) === tonight);
  const weekR = rewards.filter((r) => new Date(r.date).getTime() >= weekAgo);
  const count = (list: QuestReward[], kinds: string[]) => list.filter((r) => kinds.includes(r.kind)).length;
  const all: Omit<Quest, 'done'>[] = [
    { id: 'report_tonight', period: 'night', target: 1, progress: count(tonightR, ['verified_report', 'handover_code']), roles: ['CITIZEN'] },
    { id: 'reports_week', period: 'week', target: 3, progress: count(weekR, ['verified_report', 'handover_code']), roles: ['CITIZEN'] },
    { id: 'zones_week', period: 'week', target: 2, progress: new Set(weekR.filter((r) => HELP_KINDS.includes(r.kind) && r.zone).map((r) => r.zone)).size, roles: ['CITIZEN', 'OFFICER'] },
    { id: 'jobs_tonight', period: 'night', target: 3, progress: count(tonightR, ['officer_job']), roles: ['OFFICER'] },
    { id: 'feedback_week', period: 'week', target: 3, progress: count(weekR, ['survey_collected']), roles: ['OFFICER'] },
    { id: 'blankets_week', period: 'week', target: 5, progress: count(weekR, ['blanket_delivered']), roles: ['OFFICER', 'DONOR'] },
  ];
  const mine = all.filter((q) => q.roles.includes(role));
  return (mine.length ? mine : all.filter((q) => q.roles.includes('CITIZEN'))).map((q) => ({ ...q, progress: Math.min(q.progress, q.target), done: q.progress >= q.target }));
}

/** Period key so a chest can be opened once per quest per night/week. */
export const questKey = (q: Quest, now = Date.now()) => `${q.id}:${q.period === 'night' ? nightOf(now) : nightOf(now - (new Date(now).getUTCDay() * 86_400_000))}`;

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
export const BADGES: { id: string; rarity: Rarity }[] = [
  { id: 'first_light', rarity: 'common' },
  { id: 'pehla_kadam', rarity: 'common' },
  { id: 'cold_hands', rarity: 'rare' },
  { id: 'night_owl', rarity: 'rare' },
  { id: 'raat_ka_saathi', rarity: 'rare' },
  { id: 'mohalla_hero', rarity: 'epic' },
  { id: 'thand_ka_prahari', rarity: 'epic' },
  { id: 'week_of_warmth', rarity: 'epic' },
  { id: 'dilli_ki_dhoop', rarity: 'legendary' },
  { id: 'suraj', rarity: 'legendary' },
];

/** Which badges are earned, from verified history (and officer job counts when present). */
export function earnedBadges(rewards: QuestReward[], points: number, officer?: { jobs: number; coldJobs: number }): Set<string> {
  const helps = rewards.filter((r) => HELP_KINDS.includes(r.kind));
  const s = new Set<string>();
  if (helps.length >= 1) s.add('first_light');
  if (helps.some((r) => (r.temp ?? 99) <= 5)) s.add('cold_hands');
  if (helps.some((r) => { const h = (new Date(r.date).getUTCHours() + 5.5) % 24; return h >= 0 && h < 5; })) s.add('night_owl');
  if (new Set(helps.map((r) => r.zone).filter(Boolean)).size >= 3) s.add('mohalla_hero');
  if (streak(rewards).best >= 7) s.add('week_of_warmth');
  if (points >= 1000) s.add('suraj');
  if (officer) {
    if (officer.jobs >= 1) s.add('pehla_kadam');
    if (officer.jobs >= 10) s.add('raat_ka_saathi');
    if (officer.coldJobs >= 25) s.add('thand_ka_prahari');
    if (officer.jobs >= 50) s.add('dilli_ki_dhoop');
  }
  return s;
}
