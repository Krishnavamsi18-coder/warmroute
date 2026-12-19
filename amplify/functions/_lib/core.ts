import { db, must, listAll, nowIso, ttlIn, type M } from './data';
import { applyTrustEvent, initialTrust, type TrustEvent, type TrustState } from '../../../shared/trust-config';
import { warmthPoints, type PointKind } from '../../../shared/points';

// ───────────────────────────── System state
export async function systemState(): Promise<M<'SystemState'>> {
  const c = await db();
  const r = must(await c.models.SystemState.get({ id: 'state' }));
  if (r) return r;
  return must(await c.models.SystemState.create({ id: 'state', coldNightMode: false, nightMinTempC: 12, checkedAt: nowIso(), aiEnabled: process.env.AI_ENABLED === 'true' }))!;
}

// ───────────────────────────── Users
export async function profileOf(userId: string) {
  const c = await db();
  return must(await c.models.UserProfile.get({ id: userId }));
}

export async function trustOf(userId: string): Promise<M<'Trust'>> {
  const c = await db();
  const t = must(await c.models.Trust.get({ id: userId }));
  if (t) return t;
  const p = await profileOf(userId);
  const init = initialTrust();
  return must(
    await c.models.Trust.create({
      id: userId, owner: userId, trustScore: init.trustScore, falseReportDates: [], verifiedReportStreak: 0, verifiedTotal: 0,
      priorityTier: 'normal', badges: [], warmthPoints: 0, mohalla: p?.mohalla ?? null, displayName: p?.displayName ?? null,
    }),
  )!;
}

const toState = (t: M<'Trust'>): TrustState => ({
  trustScore: t.trustScore,
  falseReportDates: (t.falseReportDates ?? []).filter(Boolean) as string[],
  verifiedReportStreak: t.verifiedReportStreak,
  verifiedTotal: t.verifiedTotal,
  priorityTier: (t.priorityTier ?? 'normal') as TrustState['priorityTier'],
  badges: (t.badges ?? []).filter(Boolean) as string[],
});

/** Apply a trust event (Section 9) and notify the user when their tier changes. */
export async function applyTrust(userId: string, event: TrustEvent, eventAt?: string) {
  const c = await db();
  const before = await trustOf(userId);
  const next = applyTrustEvent(toState(before), event, new Date(), eventAt);
  must(
    await c.models.Trust.update({
      id: userId, trustScore: next.trustScore, falseReportDates: next.falseReportDates, verifiedReportStreak: next.verifiedReportStreak,
      verifiedTotal: next.verifiedTotal, priorityTier: next.priorityTier, badges: next.badges,
    }),
  );
  if (before.priorityTier !== next.priorityTier) {
    const msgs: Record<string, [string, string, string, string]> = {
      low: [
        'Your reports need a check for now',
        'आपकी रिपोर्ट की अभी जाँच होगी',
        'Several of your recent reports were marked as not genuine. For now, an officer checks each new report before help is sent, and you can have one open report at a time. Two verified reports in a row restore your normal status.',
        'हाल की आपकी कुछ रिपोर्ट सही नहीं पाई गईं। फ़िलहाल हर नई रिपोर्ट पर मदद भेजने से पहले एक कार्यकर्ता जाँच करेगा, और आपकी एक ही रिपोर्ट खुली रह सकती है। लगातार दो सही रिपोर्ट से आपका सामान्य दर्जा वापस आ जाएगा।',
      ],
      normal: ['Honor Restored', 'सम्मान वापस', 'Two verified reports in a row — thank you. Your reports are back to normal priority.', 'लगातार दो सही रिपोर्ट — धन्यवाद। आपकी रिपोर्ट फिर से सामान्य प्राथमिकता पर हैं।'],
      honor: ['You are now an Honor reporter', 'अब आप सम्मानित रिपोर्टर हैं', 'Your reports get higher priority and you can vouch for new users.', 'आपकी रिपोर्ट को ज़्यादा प्राथमिकता मिलेगी और आप नए लोगों की पहली रिपोर्ट की गवाही दे सकते हैं।'],
    };
    const m = msgs[next.priorityTier];
    if (m && !(before.priorityTier === 'honor' && next.priorityTier === 'normal')) {
      await notify(userId, { kind: 'trust', titleEn: m[0], titleHi: m[1], bodyEn: m[2], bodyHi: m[3], link: '/trust' });
    }
  }
  return next;
}

/** Award cold-weighted Warmth Points (only for verified outcomes). Returns the Reward record. */
export async function award(userId: string, kind: PointKind, extra: Partial<M<'Reward'>> & { quantity?: number } = {}) {
  const c = await db();
  const state = await systemState();
  const trust = await trustOf(userId);
  const temp = extra.nightMinTempC ?? state.nightMinTempC ?? 12;
  const points = warmthPoints(kind, temp, extra.quantity ?? 1, trust.priorityTier ?? 'normal');
  const { quantity: _q, ...rest } = extra;
  void _q;
  const reward = must(
    await c.models.Reward.create({
      owner: userId, kind, points, reason: kind, createdAt: nowIso(), nightMinTempC: temp, mohalla: trust.mohalla ?? null, ...rest,
    }),
  );
  if (points > 0) must(await c.models.Trust.update({ id: userId, warmthPoints: trust.warmthPoints + points }));
  return reward;
}

// ───────────────────────────── Notifications
export async function notify(
  userId: string,
  n: { kind: string; titleEn: string; titleHi: string; bodyEn: string; bodyHi: string; link?: string },
) {
  const c = await db();
  return must(await c.models.Notification.create({ owner: userId, read: false, createdAt: nowIso(), ttl: ttlIn(14 * 86400), ...n }));
}

export async function adminAlert(a: { kind: string; titleEn: string; titleHi: string; bodyEn: string; bodyHi: string; link?: string; refId?: string }) {
  const c = await db();
  return must(await c.models.AdminAlert.create({ ...a, resolved: false, createdAt: nowIso() }));
}

// ───────────────────────────── Queries
export async function onDutyOfficers() {
  const c = await db();
  return listAll((nextToken) => c.models.OfficerProfile.officersByDuty({ dutyPartition: 'ON' }, { nextToken, limit: 500 }));
}

export async function allShelters() {
  const c = await db();
  return listAll((nextToken) => c.models.Shelter.list({ nextToken, limit: 500 }));
}

export async function offersForReport(reportId: string) {
  const c = await db();
  return listAll((nextToken) => c.models.Offer.offersByReport({ reportId }, { nextToken, limit: 200 }));
}

export const OPEN_STATUSES = ['NEW', 'PRECONFIRM', 'OFFERED', 'ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'ESCALATED'] as const;
export const isOpen = (s?: string | null) => !!s && (OPEN_STATUSES as readonly string[]).includes(s);
