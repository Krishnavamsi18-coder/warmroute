import { db, must, listAll, nowIso, nightOf } from '../_lib/data';
import { presign } from '../_lib/aws';
import { systemState, trustOf, onDutyOfficers, allShelters, isOpen } from '../_lib/core';
import { geohashCenter } from '../../../shared/geo';
import { freeBeds } from '../../../shared/shelter-match';
import { needMap, zoneNamer } from './donor';
import { type Ctx, UserError, requireUser, int } from './ctx';

const median = (xs: number[]) => {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return Math.round((v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2) * 10) / 10;
};
const day = (iso?: string | null) => (iso ?? '').slice(0, 10);

async function loadOutcomes() {
  const c = await db();
  return listAll((nextToken) => c.models.Outcome.list({ nextToken, limit: 1000 }));
}

export async function publicStats() {
  const [shelters, officers, outcomes, state] = await Promise.all([allShelters(), onDutyOfficers(), loadOutcomes(), systemState()]);
  const weekAgo = Date.now() - 7 * 86_400_000;
  const week = outcomes.filter((o) => new Date(o.createdAt ?? 0).getTime() >= weekAgo && o.status === 'RESOLVED');
  const tonight = nightOf(nowIso());
  const helpedTonight = week.filter((o) => nightOf(o.createdAt ?? nowIso()) === tonight);
  return {
    bedsFree: shelters.filter((s) => s.openTonight).reduce((a, s) => a + freeBeds(s), 0),
    blanketsInStock: shelters.reduce((a, s) => a + s.blanketsInStock, 0),
    sheltersOpen: shelters.filter((s) => s.openTonight).length,
    officersOnDuty: officers.filter((o) => o.verificationStatus === 'APPROVED' && o.lastSeenAt && Date.now() - new Date(o.lastSeenAt).getTime() < 30 * 60_000).length,
    peopleHelpedWeek: week.reduce((a, o) => a + (o.peopleCount ?? 1), 0),
    peopleHelpedTonight: helpedTonight.reduce((a, o) => a + (o.peopleCount ?? 1), 0),
    blanketsWeek: week.reduce((a, o) => a + (o.blanketsGiven ?? 0), 0),
    bedsFilledWeek: week.filter((o) => o.shelterId).reduce((a, o) => a + (o.peopleCount ?? 1), 0),
    medianArrivalMinutes: median(week.map((o) => o.minutesToArrival ?? NaN)),
    coldNightMode: state.coldNightMode,
    nightMinTempC: state.nightMinTempC,
    simulated: true,
  };
}

export async function insights(ctx: Ctx) {
  const days = int(ctx.args.days, 1, 90, 28);
  const c = await db();
  const since = Date.now() - days * 86_400_000;
  const [outcomesAll, shelters, officers, state] = await Promise.all([loadOutcomes(), allShelters(), onDutyOfficers(), systemState()]);
  const outcomes = outcomesAll.filter((o) => new Date(o.createdAt ?? 0).getTime() >= since);
  const reports = await listAll((nextToken) => c.models.Report.list({ nextToken, limit: 1000 }));
  const sos = await listAll((nextToken) => c.models.SosEvent.list({ filter: { status: { ne: 'CLOSED' } }, nextToken, limit: 500 }));
  const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
  const weekAgo = Date.now() - 7 * 86_400_000;
  const resolved = outcomes.filter((o) => o.status === 'RESOLVED');

  // Charts
  const byHour = Array.from({ length: 24 }, (_, h) => ({ hour: h, reports: 0 }));
  outcomes.forEach((o) => { if (o.hourOfNight != null) byHour[o.hourOfNight].reports++; });
  const nightOrder = [18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5, 6, 7];
  const reportsByHour = nightOrder.map((h) => byHour[h]);

  const outcomeTypes: Record<string, number> = {};
  outcomes.forEach((o) => (o.actionTaken ?? []).forEach((a) => { if (a) outcomeTypes[a] = (outcomeTypes[a] ?? 0) + 1; }));
  outcomes.forEach((o) => { if (o.status && o.status !== 'RESOLVED') outcomeTypes[o.status.toLowerCase()] = (outcomeTypes[o.status.toLowerCase()] ?? 0) + 1; });

  const bins = [[0, 2], [2, 4], [4, 6], [6, 10], [10, 20], [20, 999]] as const;
  const dispatchDist = bins.map(([a, b]) => ({ bucket: b === 999 ? `${a}+` : `${a}–${b}`, count: outcomes.filter((o) => (o.minutesToDispatch ?? -1) >= a && (o.minutesToDispatch ?? -1) < b).length }));

  const perNight = new Map<string, { date: string; temp: number; helped: number; reports: number }>();
  outcomes.forEach((o) => {
    const d = day(o.createdAt);
    const e = perNight.get(d) ?? { date: d, temp: o.nightMinTempC ?? 12, helped: 0, reports: 0 };
    e.reports++;
    if (o.status === 'RESOLVED') e.helped += o.peopleCount ?? 1;
    perNight.set(d, e);
  });
  const nights = [...perNight.values()].sort((a, b) => a.date.localeCompare(b.date));

  // Occupancy % per shelter per day (top 6 busiest shelters).
  const logs = await listAll((nextToken) => c.models.OccupancyLog.list({ filter: { at: { ge: new Date(since).toISOString() } }, nextToken, limit: 1000 }));
  const byShelterDay = new Map<string, Map<string, number[]>>();
  logs.forEach((l) => {
    const m = byShelterDay.get(l.shelterId) ?? new Map<string, number[]>();
    const arr = m.get(day(l.at)) ?? [];
    if (l.bedsTotal) arr.push(Math.round(((l.bedsOccupied ?? 0) / l.bedsTotal) * 100));
    m.set(day(l.at), arr);
    byShelterDay.set(l.shelterId, m);
  });
  const busiest = [...shelters].sort((a, b) => b.bedsOccupied / Math.max(1, b.bedsTotal) - a.bedsOccupied / Math.max(1, a.bedsTotal)).slice(0, 6);
  const dates = [...new Set(logs.map((l) => day(l.at)))].sort();
  const occupancySeries = dates.map((d) => {
    const row: Record<string, number | string> = { date: d };
    busiest.forEach((s) => {
      const v = byShelterDay.get(s.id)?.get(d);
      if (v?.length) row[s.nameEn] = Math.round(v.reduce((a, b) => a + b, 0) / v.length);
    });
    return row;
  });

  const rewards = await listAll((nextToken) => c.models.Reward.list({ filter: { createdAt: { ge: new Date(since).toISOString() } }, nextToken, limit: 1000 }));
  const traffic = nights.map((n) => ({
    date: n.date,
    reports: n.reports,
    activeHelpers: new Set(rewards.filter((r) => day(r.createdAt) === n.date).map((r) => r.owner)).size,
  }));

  const need = await needMap();
  return {
    days,
    simulated: true,
    generatedAt: nowIso(),
    cards: {
      reportsToday: outcomes.filter((o) => day(new Date(new Date(o.createdAt ?? 0).getTime() + 5.5 * 3600_000).toISOString()) === today).length + reports.filter((r) => isOpen(r.status)).length,
      reportsWeek: outcomes.filter((o) => new Date(o.createdAt ?? 0).getTime() >= weekAgo).length,
      peopleHelped: resolved.reduce((a, o) => a + (o.peopleCount ?? 1), 0),
      blanketsDistributed: outcomes.reduce((a, o) => a + (o.blanketsGiven ?? 0), 0),
      bedsFilled: resolved.filter((o) => (o.actionTaken ?? []).includes('guided_to_shelter')).reduce((a, o) => a + (o.peopleCount ?? 1), 0),
      medianDispatchMinutes: median(outcomes.map((o) => o.minutesToDispatch ?? NaN)),
      medianArrivalMinutes: median(outcomes.map((o) => o.minutesToArrival ?? NaN)),
      officersOnDuty: officers.filter((o) => o.verificationStatus === 'APPROVED').length,
      openSos: sos.length,
      openReports: reports.filter((r) => isOpen(r.status)).length,
      coldNightMode: state.coldNightMode,
      nightMinTempC: state.nightMinTempC,
    },
    charts: {
      reportsByHour,
      outcomesByType: Object.entries(outcomeTypes).map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
      occupancySeries,
      occupancyShelters: busiest.map((s) => s.nameEn),
      dispatchDist,
      helpedVsTemp: nights.map((n) => ({ temp: n.temp, helped: n.helped, date: n.date })),
      traffic,
    },
    heat: need.cells,
    shelters: shelters.map((s) => ({
      id: s.id, nameEn: s.nameEn, nameHi: s.nameHi, area: s.area, bedsTotal: s.bedsTotal, bedsOccupied: s.bedsOccupied, free: freeBeds(s),
      blanketsInStock: s.blanketsInStock, qualityScore: s.qualityScore, ratingSanitation: s.ratingSanitation, ratingSafety: s.ratingSafety, feedbackCount: s.feedbackCount, themes: s.themes,
    })),
    exportRows: {
      outcomes: outcomes.map((o) => ({
        date: o.createdAt, zone_geohash6: o.geohash6, people: o.peopleCount, needs: (o.needs ?? []).join('|'), wishes: (o.personWish ?? []).join('|'),
        actions: (o.actionTaken ?? []).join('|'), blankets: o.blanketsGiven, minutes_to_dispatch: o.minutesToDispatch, minutes_to_arrival: o.minutesToArrival,
        night_min_temp_c: o.nightMinTempC, status: o.status, unmet_bed: o.unmetBed ? 'yes' : 'no',
      })),
      occupancy: logs.map((l) => ({ shelter: shelters.find((s) => s.id === l.shelterId)?.nameEn ?? l.shelterId, at: l.at, beds_occupied: l.bedsOccupied, beds_total: l.bedsTotal, blankets: l.blanketsInStock, source: l.source })),
    },
  };
}

export async function exportExtras() {
  const c = await db();
  const fb = await listAll((nextToken) => c.models.Feedback.list({ nextToken, limit: 1000 }));
  const drives = await listAll((nextToken) => c.models.DriveEvent.list({ nextToken, limit: 500 }));
  return { fb, drives };
}

export async function reportLink(ctx: Ctx) {
  const c = await db();
  const r = must(await c.models.WeeklyReport.get({ id: String(ctx.args.reportId) }));
  if (!r?.pdfKey) throw new UserError('not_found');
  return { url: await presign(r.pdfKey, 3600) };
}

// ───────────────────────────── Rewards: Night Sky, leagues, certificates
const CONSTELLATION_SUFFIX = [['Star', 'तारा'], ['Pair', 'जोड़ी'], ['Arc', 'चाप'], ['Cluster', 'गुच्छा']] as const;

export async function nightSky(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const rewards = (await listAll((nextToken) => c.models.Reward.list({ filter: { owner: { eq: sub } }, nextToken, limit: 1000 }))).filter((r) => r.kind !== 'certificate');
  const trust = await trustOf(sub);
  const name = await zoneNamer();
  const stars = rewards.filter((r) => r.geohash5).map((r) => {
    const ctr = geohashCenter(r.geohash5!);
    return {
      id: r.id, zone: r.geohash5!, lat: ctr.lat, lng: ctr.lng, date: r.createdAt, temp: r.nightMinTempC, kind: r.kind, points: r.points,
      summaryEn: r.summaryEn, summaryHi: r.summaryHi, placeName: name(r.geohash5!), gratitude: r.gratitude,
    };
  });
  const groups = new Map<string, typeof stars>();
  stars.forEach((s) => groups.set(s.zone, [...(groups.get(s.zone) ?? []), s]));
  const constellations = [...groups.entries()].map(([zone, list]) => {
    const suf = CONSTELLATION_SUFFIX[Math.min(list.length, 4) - 1];
    return { zone, nameEn: `${list[0].placeName} ${suf[0]}`, nameHi: `${list[0].placeName} ${suf[1]}`, count: list.length };
  });
  return {
    stars, constellations, points: trust.warmthPoints, tier: trust.priorityTier, badges: trust.badges, trustScore: trust.trustScore,
    verified: trust.verifiedTotal, streak: trust.verifiedReportStreak,
  };
}

export async function leagues() {
  const c = await db();
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const rewards = await listAll((nextToken) => c.models.Reward.list({ filter: { createdAt: { ge: weekAgo } }, nextToken, limit: 1000 }));
  const trusts = await listAll((nextToken) => c.models.Trust.list({ nextToken, limit: 1000 }));
  const members = new Map<string, number>();
  trusts.forEach((t) => { if (t.mohalla) members.set(t.mohalla, (members.get(t.mohalla) ?? 0) + 1); });
  const table = new Map<string, { mohalla: string; helps: number; blankets: number; feedback: number; points: number; active: Set<string> }>();
  rewards.forEach((r) => {
    if (!r.mohalla || r.kind === 'certificate') return;
    const e = table.get(r.mohalla) ?? { mohalla: r.mohalla, helps: 0, blankets: 0, feedback: 0, points: 0, active: new Set<string>() };
    if (['verified_report', 'handover_code', 'officer_job'].includes(r.kind ?? '')) e.helps++;
    if (r.kind === 'blanket_delivered') e.blankets += Math.max(1, Math.round((r.points ?? 3) / 3));
    if (r.kind === 'survey_collected') e.feedback++;
    e.points += r.points ?? 0;
    if (r.owner) e.active.add(r.owner);
    table.set(r.mohalla, e);
  });
  const rows = [...table.values()].map((e) => {
    const users = Math.max(e.active.size, members.get(e.mohalla) ?? 1, 1);
    return { mohalla: e.mohalla, helps: e.helps, blankets: e.blankets, feedback: e.feedback, points: e.points, activeUsers: users, warmthIndex: Math.round(((e.helps + e.blankets + e.feedback) / users) * 100) / 100 };
  }).sort((a, b) => b.warmthIndex - a.warmthIndex || b.helps - a.helps);

  // City-wide weekly goals (blankets delivered in a zone this week via outcomes).
  const outcomes = await listAll((nextToken) => c.models.Outcome.list({ filter: { createdAt: { ge: weekAgo } }, nextToken, limit: 1000 }));
  const shelters = await allShelters();
  const goals = [
    { area: 'Yamuna Pushta', target: 60 },
    { area: 'Kashmere Gate', target: 40 },
    { area: 'Nizamuddin', target: 30 },
  ].map((g) => {
    const s = shelters.find((x) => x.area === g.area);
    const zone = s ? (s.geohash6 ?? '').slice(0, 4) : '';
    const done = zone ? outcomes.filter((o) => o.geohash6.startsWith(zone)).reduce((a, o) => a + (o.blanketsGiven ?? 0), 0) : 0;
    return { area: g.area, target: g.target, done: Math.min(done, g.target * 2), titleEn: `Keep ${g.area} warm: ${g.target} blankets`, titleHi: `${g.area} को गर्म रखें: ${g.target} कंबल` };
  });
  return { rows, goals, weekStart: weekAgo };
}

export async function issueCertificate(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const rewards = (await listAll((nextToken) => c.models.Reward.list({ filter: { owner: { eq: sub } }, nextToken, limit: 1000 }))).filter((r) => r.kind !== 'certificate');
  const profile = must(await c.models.UserProfile.get({ id: sub }));
  const jobs = rewards.filter((r) => r.kind === 'officer_job').length;
  const verified = rewards.filter((r) => ['verified_report', 'handover_code'].includes(r.kind ?? '')).length;
  const blankets = rewards.filter((r) => r.kind === 'blanket_delivered').length;
  const surveys = rewards.filter((r) => r.kind === 'survey_collected').length;
  const hours = Math.round((jobs * 0.5 + verified * 0.25 + surveys * 0.25) * 10) / 10;
  const points = rewards.reduce((a, r) => a + (r.points ?? 0), 0);
  const summary = { name: profile?.displayName ?? 'WarmRoute volunteer', jobs, verified, blankets, surveys, hours, points, issuedAt: nowIso() };
  const cert = must(await c.models.Reward.create({ owner: sub, kind: 'certificate', points: 0, reason: JSON.stringify(summary), createdAt: nowIso() }));
  return { ok: true, certId: cert!.id, ...summary };
}

export async function verifyCertificate(ctx: Ctx) {
  const c = await db();
  const r = must(await c.models.Reward.get({ id: String(ctx.args.certId) }));
  if (!r || r.kind !== 'certificate') return { valid: false };
  try {
    return { valid: true, certId: r.id, ...JSON.parse(r.reason ?? '{}') };
  } catch {
    return { valid: false };
  }
}
