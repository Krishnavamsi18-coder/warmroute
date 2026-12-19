import { randomInt } from 'node:crypto';
import { db, must, listAll, nowIso, ttlIn } from '../_lib/data';
import { reverseGeocode } from '../_lib/aws';
import { systemState, trustOf, isOpen, notify, offersForReport, adminAlert } from '../_lib/core';
import { dispatchReport, checkReport } from '../_lib/dispatch';
import { kickAutopilot } from '../_lib/demo';
import { inDelhi, geohash } from '../../../shared/geo';
import { priorityScore, NEEDS } from '../../../shared/priority';
import { TRUST, maxOpenReports } from '../../../shared/trust-config';
import { type Ctx, UserError, requireUser, str, int } from './ctx';

const REPORT_TTL_SECONDS = 72 * 3600;

export async function createReport(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const lat = Number(ctx.args.lat);
  const lng = Number(ctx.args.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new UserError('bad_location');
  if (!inDelhi(lat, lng)) return { ok: false, error: 'outside_delhi' };

  const peopleCount = int(ctx.args.peopleCount, 1, 10, 1);
  const needs = ((ctx.args.needs as string[] | null) ?? []).filter((n) => (NEEDS as readonly string[]).includes(n));
  const note = str(ctx.args.note, 280);

  const trust = await trustOf(sub);
  const tier = (trust.priorityTier ?? 'normal') as 'normal' | 'low' | 'honor';

  // Rate limits: open reports per tier, and 6 per hour.
  const mine = await listAll((nextToken) => c.models.Report.list({ filter: { owner: { eq: sub } }, nextToken, limit: 500 }));
  const open = mine.filter((r) => isOpen(r.status));
  if (open.length >= maxOpenReports(tier)) return { ok: false, error: tier === 'low' ? 'low_tier_one_open' : 'too_many_open', openReportId: open[0]?.id };
  const hourAgo = Date.now() - 3600_000;
  if (mine.filter((r) => new Date(r.createdAt).getTime() >= hourAgo).length >= TRUST.maxReportsPerHour) return { ok: false, error: 'rate_limited' };

  const state = await systemState();
  const score = priorityScore({ needs, peopleCount, coldNightMode: !!state.coldNightMode, tier });
  const landmark = str(ctx.args.landmark, 160) || (await reverseGeocode({ lat, lng })) || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

  const report = must(
    await c.models.Report.create({
      owner: sub, lat, lng, geohash6: geohash(lat, lng), landmark, peopleCount, observedNeeds: needs, note: note || null, status: 'NEW',
      priorityScore: score, reporterTier: tier, offersMade: 0, offerHistory: JSON.stringify([]), nightMinTempC: state.nightMinTempC,
      ttl: ttlIn(REPORT_TTL_SECONDS), verified: false,
    }),
  )!;
  const code = String(randomInt(0, 10000)).padStart(4, '0');
  must(await c.models.HandoverSecret.create({ id: report.id, owner: sub, code, ttl: ttlIn(REPORT_TTL_SECONDS) }));

  const d = await dispatchReport(report.id);
  await kickAutopilot();
  return { ok: true, reportId: report.id, status: d.status, priorityScore: score, tier };
}

export async function cancelReport(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const r = must(await c.models.Report.get({ id: String(ctx.args.reportId) }));
  if (!r || (r.owner !== sub && !ctx.isAdmin)) throw new UserError('not_found');
  if (!isOpen(r.status)) return { ok: false, status: r.status };
  must(await c.models.Report.update({ id: r.id, status: 'CANCELLED', resolvedAt: nowIso() }));
  for (const o of await offersForReport(r.id)) {
    if (o.status === 'PENDING' || o.status === 'ACCEPTED') {
      await c.models.Offer.update({ id: o.id, status: 'CANCELLED', jobStatus: 'CANCELLED' });
      if (o.status === 'ACCEPTED' && o.owner) {
        await c.models.OfficerProfile.update({ id: o.owner, activeJobId: null });
        await notify(o.owner, {
          kind: 'cancelled', link: '/officer', titleEn: 'Request cancelled', titleHi: 'अनुरोध रद्द',
          bodyEn: 'The reporter cancelled this request. Thank you for responding.', bodyHi: 'रिपोर्ट करने वाले ने यह अनुरोध रद्द कर दिया। जवाब देने के लिए धन्यवाद।',
        });
      }
    }
  }
  return { ok: true, status: 'CANCELLED' };
}

export async function checkOffer(ctx: Ctx) {
  requireUser(ctx);
  return { status: await checkReport(String(ctx.args.reportId)) };
}

export async function appealReport(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const r = must(await c.models.Report.get({ id: String(ctx.args.reportId) }));
  if (!r || r.owner !== sub) throw new UserError('not_found');
  if (r.status !== 'FALSE_REPORT') return { ok: false, error: 'not_false' };
  if (r.appealed) return { ok: false, error: 'already_appealed' };
  const trust = await trustOf(sub);
  const markedAt = [...(trust.falseReportDates ?? [])].filter(Boolean).pop() ?? r.resolvedAt ?? nowIso();
  const appeal = must(
    await c.models.Appeal.create({
      owner: sub, reportId: r.id, reason: str(ctx.args.reason, 500), officerId: r.assignedOfficerId, falseReason: r.falseReason,
      markedAt: r.resolvedAt ?? markedAt, status: 'OPEN',
    }),
  );
  must(await c.models.Report.update({ id: r.id, appealed: true }));
  await adminAlert({
    kind: 'appeal', refId: appeal!.id, link: '/admin', titleEn: 'New false-report appeal', titleHi: 'ग़लत रिपोर्ट के फ़ैसले पर नई अपील',
    bodyEn: `Officer reason: ${r.falseReason ?? '—'}. Reporter says: ${str(ctx.args.reason, 200)}`,
    bodyHi: `कार्यकर्ता का कारण: ${r.falseReason ?? '—'}। रिपोर्टर का कहना: ${str(ctx.args.reason, 200)}`,
  });
  return { ok: true, appealId: appeal!.id };
}

/** Everything the home screens need in one call. */
export async function myOverview(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const [trust, profile, state, officer] = await Promise.all([
    trustOf(sub),
    c.models.UserProfile.get({ id: sub }).then((r) => r.data),
    systemState(),
    c.models.OfficerProfile.get({ id: sub }).then((r) => r.data),
  ]);
  const reports = await listAll((nextToken) => c.models.Report.list({ filter: { owner: { eq: sub } }, nextToken, limit: 500 }));
  reports.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  let activeOffer = null;
  let pendingOffers: unknown[] = [];
  if (officer) {
    const offers = await listAll((nextToken) => c.models.Offer.list({ filter: { owner: { eq: sub } }, nextToken, limit: 500 }));
    activeOffer = offers.find((o) => o.status === 'ACCEPTED' && o.reportId === officer.activeJobId) ?? null;
    pendingOffers = offers.filter((o) => o.status === 'PENDING' && o.expiresAt && new Date(o.expiresAt).getTime() > Date.now());
  }
  let managedShelter = null;
  if (ctx.groups.includes('SHELTER_MANAGER') || ctx.isAdmin) {
    const s = await listAll((nextToken) => c.models.Shelter.list({ filter: { managerUserId: { eq: sub } }, nextToken, limit: 100 }));
    managedShelter = s[0] ?? null;
  }
  const app = await listAll((nextToken) => c.models.Application.list({ filter: { owner: { eq: sub } }, nextToken, limit: 50 }));
  return {
    trust, profile, state, officer, activeOffer, pendingOffers, managedShelter,
    applications: app.map((a) => ({ id: a.id, kind: a.kind, status: a.status, createdAt: a.createdAt, adminNote: a.adminNote })),
    openReports: reports.filter((r) => isOpen(r.status)).map((r) => ({ id: r.id, status: r.status, landmark: r.landmark, createdAt: r.createdAt })),
    recentReports: reports.slice(0, 10).map((r) => ({
      id: r.id, status: r.status, landmark: r.landmark, createdAt: r.createdAt, verified: r.verified, appealed: r.appealed, falseReason: r.falseReason,
    })),
  };
}
