import { randomBytes } from 'node:crypto';
import { db, must, listAll, nowIso } from '../_lib/data';
import { systemState, award, allShelters } from '../_lib/core';
import { geohash, geohashCenter, haversineKm } from '../../../shared/geo';
import { freeBeds } from '../../../shared/shelter-match';
import { type Ctx, UserError, requireUser, str, int, parseJson } from './ctx';

/** Human name for a geohash5 zone: the nearest shelter's area (seeded with real Delhi neighbourhoods). */
export async function zoneNamer() {
  const shelters = await allShelters();
  return (zone: string) => {
    const c = geohashCenter(zone);
    let best = { name: zone, km: Infinity };
    for (const s of shelters) {
      const km = haversineKm(c.lat, c.lng, s.lat, s.lng);
      if (km < best.km) best = { name: s.area ?? s.nameEn, km };
    }
    return best.km <= 6 ? best.name : `Zone ${zone}`;
  };
}

/** Need Map: anonymised geohash5 cells only (never individual locations), plus shelters low on blankets. */
export async function needMap() {
  const c = await db();
  const since = Date.now() - 28 * 86_400_000;
  const outcomes = await listAll((nextToken) => c.models.Outcome.list({ nextToken, limit: 1000 }));
  const recent = outcomes.filter((o) => new Date(o.createdAt ?? 0).getTime() >= since);
  const name = await zoneNamer();
  const zones = new Map<string, { zone: string; name: string; helps: number; unmetBeds: number; noBlanket: number; blanketsGiven: number; nights: Set<string> }>();
  for (const o of recent) {
    const z = o.geohash6.slice(0, 5);
    const e = zones.get(z) ?? { zone: z, name: name(z), helps: 0, unmetBeds: 0, noBlanket: 0, blanketsGiven: 0, nights: new Set<string>() };
    e.helps += o.peopleCount ?? 1;
    if (o.unmetBed) { e.unmetBeds += o.peopleCount ?? 1; e.nights.add((o.createdAt ?? '').slice(0, 10)); }
    if ((o.needs ?? []).includes('no_blanket')) e.noBlanket += o.peopleCount ?? 1;
    e.blanketsGiven += o.blanketsGiven ?? 0;
    zones.set(z, e);
  }
  const shelters = await allShelters();
  const cells = [...zones.values()].map((z) => {
    const center = geohashCenter(z.zone);
    const demand = z.unmetBeds * 2 + z.noBlanket + z.helps * 0.5;
    return { zone: z.zone, name: z.name, lat: center.lat, lng: center.lng, helps: z.helps, unmetBeds: z.unmetBeds, unmetNights: z.nights.size, noBlanket: z.noBlanket, blanketsGiven: z.blanketsGiven, demand: Math.round(demand * 10) / 10 };
  }).sort((a, b) => b.demand - a.demand);
  return {
    cells,
    lowStock: shelters
      .filter((s) => s.blanketsInStock < 40)
      .sort((a, b) => a.blanketsInStock - b.blanketsInStock)
      .map((s) => ({ id: s.id, nameEn: s.nameEn, nameHi: s.nameHi, area: s.area, lat: s.lat, lng: s.lng, blanketsInStock: s.blanketsInStock, free: freeBeds(s), category: s.category })),
  };
}

export async function createDrive(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const plan = parseJson<{ allocations?: { zone?: string; name?: string; shelterId?: string; blankets?: number }[]; timeWindow?: string }>(ctx.args.plan, {});
  const allocs = plan.allocations ?? [];
  const profile = must(await c.models.UserProfile.get({ id: sub }));
  const drive = must(
    await c.models.DriveEvent.create({
      organizerId: sub, organizerName: profile?.displayName ?? 'Donor', title: str(ctx.args.title, 120), date: str(ctx.args.date, 10),
      timeWindow: str(ctx.args.timeWindow, 40) || plan.timeWindow || '20:00–23:00', blanketsPlanned: int(ctx.args.blanketsPlanned, 1, 100000, 100),
      targetZones: allocs.map((a) => a.zone).filter(Boolean) as string[], zoneNames: allocs.map((a) => a.name).filter(Boolean) as string[],
      shelterIds: allocs.map((a) => a.shelterId).filter(Boolean) as string[], plan: JSON.stringify(plan), status: 'PLANNED', volunteerIds: [], blanketsHandedOver: 0,
      createdAt: nowIso(),
    }),
  );
  return { ok: true, driveId: drive!.id };
}

export async function joinDrive(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const d = must(await c.models.DriveEvent.get({ id: String(ctx.args.driveId) }));
  if (!d) throw new UserError('not_found');
  const ids = new Set((d.volunteerIds ?? []).filter(Boolean) as string[]);
  const joined = !ids.has(sub);
  if (joined) ids.add(sub); else ids.delete(sub);
  must(await c.models.DriveEvent.update({ id: d.id, volunteerIds: [...ids] }));
  return { ok: true, joined, volunteers: ids.size };
}

export async function createBatches(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const n = int(ctx.args.batches, 1, 50, 1);
  const per = int(ctx.args.perBatch, 1, 500, 10);
  const driveId = str(ctx.args.driveId, 80) || null;
  const out = [];
  for (let i = 0; i < n; i++) {
    const qrCode = `WR-B-${randomBytes(4).toString('hex').toUpperCase()}`;
    out.push(must(await c.models.BlanketBatch.create({ owner: sub, driveId, quantity: per, qrCode, deliveredCount: 0, createdAt: nowIso() })));
  }
  return { ok: true, batches: out };
}

async function batchByCode(code: string) {
  const c = await db();
  const list = await listAll((nextToken) => c.models.BlanketBatch.list({ filter: { qrCode: { eq: code.trim().toUpperCase() } }, nextToken, limit: 1000 }));
  return list[0] ?? null;
}

/** Records a delivery from a donor batch → Blanket Journey event, drive progress, donor points. */
export async function deliverFromBatch(code: string, count: number, where: { geohash6: string; placeName: string; kind: string }) {
  const c = await db();
  const b = await batchByCode(code);
  if (!b) throw new UserError('batch_not_found');
  const remaining = b.quantity - (b.deliveredCount ?? 0);
  const n = Math.min(count, Math.max(0, remaining));
  if (n <= 0) return { ok: false, error: 'batch_used_up' };
  const state = await systemState();
  must(await c.models.BlanketBatch.update({ id: b.id, deliveredCount: (b.deliveredCount ?? 0) + n }));
  must(
    await c.models.BlanketJourneyEvent.create({
      batchId: b.id, donorId: b.owner, geohash6: where.geohash6, placeName: where.placeName, count: n, at: nowIso(), nightMinTempC: state.nightMinTempC, kind: where.kind,
    }),
  );
  if (b.driveId) {
    const d = must(await c.models.DriveEvent.get({ id: b.driveId }));
    if (d) must(await c.models.DriveEvent.update({ id: d.id, blanketsHandedOver: (d.blanketsHandedOver ?? 0) + n, status: 'LIVE' }));
  }
  // Saath: one automatic Blanket Journey post when a batch's last blanket is handed over.
  if ((b.deliveredCount ?? 0) + n >= b.quantity) {
    await c.models.Post.create({
      authorName: 'WarmRoute', type: 'drive', language: 'en', translatedTo: 'hi', moderationStatus: 'APPROVED', createdAt: nowIso(),
      likes: 0, cheers: 0, warmth: 0, kambals: 0, commentCount: 0,
      textOriginal: `Blanket Journey: all ${b.quantity} blankets from batch ${b.qrCode} have reached people tonight. The last one was handed over near ${where.placeName}.`,
      textTranslated: `कंबल यात्रा: बैच ${b.qrCode} के सभी ${b.quantity} कंबल आज रात लोगों तक पहुँच गए। आख़िरी कंबल ${where.placeName} के पास दिया गया।`,
    }).catch(() => null);
  }
  if (b.owner) {
    await award(b.owner, 'blanket_delivered', {
      quantity: n, geohash5: where.geohash6.slice(0, 5), placeName: where.placeName,
      summaryEn: `${n} blanket(s) reached ${where.placeName}`, summaryHi: `${n} कंबल ${where.placeName} पहुँचे`,
    });
  }
  return { ok: true, delivered: n, batchId: b.id };
}

/** Officer/shelter scans a batch QR: ACCEPT (take custody) or DELIVER (hand out at a shelter). */
export async function scanBatch(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const code = str(ctx.args.qrCode, 40);
  const b = await batchByCode(code);
  if (!b) return { ok: false, error: 'batch_not_found' };
  const action = String(ctx.args.action);
  if (action === 'ACCEPT') {
    const officer = must(await c.models.OfficerProfile.get({ id: sub }));
    const shelterId = str(ctx.args.shelterId, 80);
    if (shelterId) {
      const s = must(await c.models.Shelter.get({ id: shelterId }));
      if (!s) throw new UserError('not_found');
      must(await c.models.BlanketBatch.update({ id: b.id, handedToShelterId: s.id, holderName: s.nameEn }));
      must(await c.models.Shelter.update({ id: s.id, blanketsInStock: s.blanketsInStock + (b.quantity - (b.deliveredCount ?? 0)) }));
      await c.models.BlanketJourneyEvent.create({ batchId: b.id, donorId: b.owner, geohash6: s.geohash6 ?? geohash(s.lat, s.lng), placeName: s.nameEn, count: 0, at: nowIso(), kind: 'received_by_shelter' });
    } else if (officer) {
      must(await c.models.BlanketBatch.update({ id: b.id, handedToOfficerId: officer.id, holderName: `${officer.ngoName ?? ''}` }));
      must(await c.models.OfficerProfile.update({ id: officer.id, blanketsInHand: (officer.blanketsInHand ?? 0) + (b.quantity - (b.deliveredCount ?? 0)) }));
      await c.models.BlanketJourneyEvent.create({ batchId: b.id, donorId: b.owner, geohash6: officer.geohash6, placeName: officer.ngoName ?? 'NGO patrol', count: 0, at: nowIso(), kind: 'received_by_officer' });
    }
    return { ok: true, batch: { qrCode: b.qrCode, quantity: b.quantity, delivered: b.deliveredCount ?? 0 } };
  }
  if (action === 'DELIVER') {
    const shelterId = str(ctx.args.shelterId, 80);
    const s = shelterId ? must(await c.models.Shelter.get({ id: shelterId })) : null;
    const officer = must(await c.models.OfficerProfile.get({ id: sub }));
    const gh = s ? s.geohash6 ?? geohash(s.lat, s.lng) : officer?.geohash6 ?? 'ttnfv';
    return deliverFromBatch(code, int(ctx.args.count, 1, 500, 1), { geohash6: gh, placeName: s?.nameEn ?? officer?.ngoName ?? 'Delhi', kind: s ? 'shelter' : 'officer' });
  }
  throw new UserError('unknown_action');
}

export async function batchJourney(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const batches = await listAll((nextToken) => c.models.BlanketBatch.list({ filter: ctx.isAdmin ? undefined : { owner: { eq: sub } }, nextToken, limit: 1000 }));
  const events = [];
  for (const b of batches) {
    const ev = await listAll((nextToken) => c.models.BlanketJourneyEvent.journeyByBatch({ batchId: b.id }, { nextToken }));
    events.push(...ev.map((e) => ({ ...e, qrCode: b.qrCode, center: e.geohash6 ? geohashCenter(e.geohash6.slice(0, 5)) : null })));
  }
  events.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
  const drives = await listAll((nextToken) => c.models.DriveEvent.list({ filter: ctx.isAdmin ? undefined : { organizerId: { eq: sub } }, nextToken, limit: 500 }));
  return {
    batches,
    events,
    drives,
    totals: {
      pledged: batches.reduce((a, b) => a + b.quantity, 0),
      delivered: batches.reduce((a, b) => a + (b.deliveredCount ?? 0), 0),
      drives: drives.length,
    },
  };
}
