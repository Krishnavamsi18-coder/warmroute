/** Section 9 — every trust rule and threshold lives here. */
export const TRUST = {
  start: 60,
  max: 100,
  min: 0,
  verifiedDelta: 5,
  falseDelta: -15,
  notFoundDelta: 0,
  falseWindowDays: 30,
  lowTierAfterFalseCount: 4, // "more than 3 in 30 days" → the 4th
  recoveryVerifiedStreak: 2,
  honorMinScore: 85,
  honorMinVerified: 10,
  lowTierMaxOpenReports: 1,
  normalMaxOpenReports: 3,
  maxReportsPerHour: 6,
  falseMarkMinMinutesAfterArrival: 2,
  officerFalseMarkFlagCount: 3, // false marks by one officer within 7 days → flag to ADMIN
  officerFalseMarkFlagDays: 7,
} as const;

export const HONOR_RESTORED = 'honor_restored';

export interface TrustState {
  trustScore: number;
  falseReportDates: string[]; // ISO timestamps of false marks (pruned to window)
  verifiedReportStreak: number;
  verifiedTotal: number;
  priorityTier: 'normal' | 'low' | 'honor';
  badges: string[];
}

export type TrustEvent = 'VERIFIED' | 'NOT_FOUND' | 'FALSE_REPORT' | 'APPEAL_UPHELD';

export const initialTrust = (): TrustState => ({
  trustScore: TRUST.start, falseReportDates: [], verifiedReportStreak: 0, verifiedTotal: 0, priorityTier: 'normal', badges: [],
});

const clamp = (n: number) => Math.max(TRUST.min, Math.min(TRUST.max, n));

export function pruneFalseDates(dates: string[], now: Date): string[] {
  const cutoff = now.getTime() - TRUST.falseWindowDays * 86_400_000;
  return dates.filter((d) => new Date(d).getTime() >= cutoff);
}

/** Pure state transition. `eventAt` = when the false mark happened (for APPEAL_UPHELD, the mark being reversed). */
export function applyTrustEvent(prev: TrustState, event: TrustEvent, now: Date, eventAt?: string): TrustState {
  const s: TrustState = { ...prev, falseReportDates: pruneFalseDates(prev.falseReportDates, now), badges: [...prev.badges] };

  if (event === 'NOT_FOUND') return s;

  if (event === 'FALSE_REPORT') {
    s.trustScore = clamp(s.trustScore + TRUST.falseDelta);
    s.falseReportDates.push(now.toISOString());
    s.verifiedReportStreak = 0;
    if (s.falseReportDates.length >= TRUST.lowTierAfterFalseCount) s.priorityTier = 'low';
    else if (s.priorityTier === 'honor') s.priorityTier = 'normal';
    return s;
  }

  if (event === 'APPEAL_UPHELD') {
    s.trustScore = clamp(s.trustScore - TRUST.falseDelta);
    if (eventAt) {
      const i = s.falseReportDates.indexOf(eventAt);
      if (i >= 0) s.falseReportDates.splice(i, 1);
      else s.falseReportDates.pop();
    } else s.falseReportDates.pop();
    if (s.priorityTier === 'low' && s.falseReportDates.length < TRUST.lowTierAfterFalseCount) s.priorityTier = 'normal';
    return promoteHonor(s);
  }

  // VERIFIED
  s.trustScore = clamp(s.trustScore + TRUST.verifiedDelta);
  s.verifiedReportStreak += 1;
  s.verifiedTotal += 1;
  if (s.priorityTier === 'low' && s.verifiedReportStreak >= TRUST.recoveryVerifiedStreak) {
    s.priorityTier = 'normal';
    s.falseReportDates = [];
    if (!s.badges.includes(HONOR_RESTORED)) s.badges.push(HONOR_RESTORED);
  }
  return promoteHonor(s);
}

function promoteHonor(s: TrustState): TrustState {
  if (s.priorityTier === 'normal' && s.trustScore >= TRUST.honorMinScore && s.verifiedTotal >= TRUST.honorMinVerified) {
    s.priorityTier = 'honor';
  }
  return s;
}

export const maxOpenReports = (tier: TrustState['priorityTier']) =>
  tier === 'low' ? TRUST.lowTierMaxOpenReports : TRUST.normalMaxOpenReports;
