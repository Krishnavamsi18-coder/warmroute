import { describe, expect, it } from 'vitest';
import { rankFor, levelFor, nightOf, streak, quests, earnedBadges } from '../shared/quest';

const NOW = Date.parse('2026-12-20T17:00:00Z'); // 22:30 IST on the 20th
const at = (isoIst: string) => new Date(Date.parse(`${isoIst}+05:30`)).toISOString();

describe('ranks and levels', () => {
  it('maps points to ranks with progress to the next', () => {
    expect(rankFor(0).rank).toBe('chingari');
    expect(rankFor(60)).toMatchObject({ rank: 'diya', next: 'mashaal', toNext: 90 });
    expect(rankFor(5000)).toMatchObject({ rank: 'suraj', next: null, progress: 1 });
  });
  it('levels grow and never drop below 1', () => {
    expect(levelFor(0)).toBe(1);
    expect(levelFor(600)).toBeGreaterThan(levelFor(100));
  });
});

describe('nights and streaks', () => {
  it('counts the small hours as the previous night', () => {
    expect(nightOf(at('2026-12-21T03:00:00'))).toBe('2026-12-20');
    expect(nightOf(at('2026-12-20T22:00:00'))).toBe('2026-12-20');
  });
  it('counts consecutive helped nights and bridges a gap with a freeze token', () => {
    const r = (d: string) => ({ date: at(`${d}T22:00:00`), kind: 'verified_report', points: 10 });
    const week = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'].map(r);
    const recent = [r('2026-12-17'), r('2026-12-18'), r('2026-12-20')]; // the 19th missed
    const s = streak([...week, ...recent], NOW);
    expect(s.best).toBe(7);
    expect(s.tokens).toBe(1);
    expect(s.current).toBe(3);
    expect(s.tokensUsed).toBe(1);
    expect(s.helpedTonight).toBe(true);
  });
});

describe('quests and badges', () => {
  it('completes the nightly report quest from a verified report tonight', () => {
    const q = quests([{ date: at('2026-12-20T21:00:00'), kind: 'verified_report', points: 19 }], 'CITIZEN', NOW);
    expect(q.find((x) => x.id === 'report_tonight')?.done).toBe(true);
    expect(q.find((x) => x.id === 'reports_week')).toMatchObject({ progress: 1, done: false });
  });
  it('awards cold and officer badges only from real history', () => {
    const b = earnedBadges([{ date: at('2026-12-20T23:30:00'), kind: 'handover_code', points: 15, temp: 3.8 }], 40, { jobs: 12, coldJobs: 2 });
    expect([...b].sort()).toEqual(['cold_hands', 'first_light', 'pehla_kadam', 'raat_ka_saathi']);
  });
});
