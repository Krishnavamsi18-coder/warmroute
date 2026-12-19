import { db, must, listAll, nowIso, minutesBetween, istHour, nightOf, type M } from '../_lib/data';
import { etaFromOne } from '../_lib/aws';
import { systemState, applyTrust, award, notify, adminAlert, allShelters, trustOf } from '../_lib/core';
import { acceptOffer, closeOfferAndRedispatch } from '../_lib/dispatch';
import { geohash, haversineKm, inDelhi } from '../../../shared/geo';
import { fallbackEtaMinutes, type Vehicle } from '../../../shared/dispatch-rank';
import { TRUST } from '../../../shared/trust-config';
import { matchShelters, freeBeds, type ShelterLite } from '../../../shared/shelter-match';
import { officerTitles } from '../../../shared/points';
import { type Ctx, UserError, requireUser, str, int } from './ctx';

const VEHICLES = ['walk', 'two_wheeler', 'car', 'van'];
const HOLD_MINUTES = 45;

async function myOfficer(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const o = must(await c.models.OfficerProfile.get({ id: sub }));
  if (!o || o.verificationStatus !== 'APPROVED') throw new UserError('not_verified_officer');
  return o;
}

export async function setDuty(ctx: Ctx) {
  const o = await myOfficer(ctx);
  const c = await db();
  const on = ctx.args.onDuty === true;
  const lat = ctx.args.lat as number | null;
  const lng = ctx.args.lng as number | null;
  if (on && (lat == null || lng == null)) throw new UserError('location_required');
  if (on && !inDelhi(lat!, lng!)) return { ok: false, error: 'outside_delhi' };
  const vehicle = VEHICLES.includes(String(ctx.args.vehicleType)) ? (String(ctx.args.vehicleType) as Vehicle) : undefined;
  const upd = must(
    await c.models.OfficerProfile.update({
      id: o.id, onDuty: on, dutyPartition: on ? 'ON' : 'OFF',
      ...(lat != null && lng != null ? { lat, lng, geohash6: geohash(lat, lng) } : {}),
      lastSeenAt: nowIso(),
      ...(vehicle ? { vehicleType: vehicle } : {}),
      ...(ctx.args.blanketsInHand != null ? { blanketsInHand: int(ctx.args.blanketsInHand, 0, 500, 0) } : {}),
    }),
  );
  return { ok: true, officer: upd };
}

/** Officer position every 15 s while On Duty; mirrored to the reporter's map only during an active job. */
export async function pushLocation(ctx: Ctx) {
  const o = await myOfficer(ctx);
  const c = await db();
  const lat = Number(ctx.args.lat);
  const lng = Number(ctx.args.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new UserError('bad_location');
  await c.models.OfficerProfile.update({ id: o.id, lat, lng, geohash6: geohash(lat, lng), lastSeenAt: nowIso() });
  if (o.activeJobId) {
    const r = must(await c.models.Report.get({ id: o.activeJobId }));
    if (r && ['ASSIGNED', 'EN_ROUTE'].includes(r.status ?? '')) {
      const km = haversineKm(lat, lng, r.lat, r.lng);
      await c.models.Report.update({
        id: r.id, officerLat: lat, officerLng: lng, status: 'EN_ROUTE',
        etaMinutes: fallbackEtaMinutes(km, (o.vehicleType ?? 'walk') as Vehicle),
      });
    }
  }
  return { ok: true };
}

export async function setBlankets(ctx: Ctx) {
  const o = await myOfficer(ctx);
  const c = await db();
  must(await c.models.OfficerProfile.update({ id: o.id, blanketsInHand: int(ctx.args.count, 0, 500, 0) }));
  return { ok: true };
}

export async function respondOffer(ctx: Ctx) {
  const o = await myOfficer(ctx);
  const c = await db();
  const offer = must(await c.models.Offer.get({ id: String(ctx.args.offerId) }));
  if (!offer || offer.owner !== o.id) throw new UserError('not_found');
  if (offer.status !== 'PENDING') return { ok: false, reason: offer.status };
  const report = must(await c.models.Report.get({ id: offer.reportId }));
  if (!report) throw new UserError('not_found');

  if (ctx.args.accept !== true) {
    if (offer.kind === 'OPEN') {
      must(await c.models.Offer.update({ id: offer.id, status: 'DECLINED' }));
      return { ok: true, declined: true };
    }
    if (report.currentOfferId === offer.id) await closeOfferAndRedispatch(report, offer.id, 'DECLINED');
    else must(await c.models.Offer.update({ id: offer.id, status: 'DECLINED' }));
    return { ok: true, declined: true };
  }
  if (o.activeJobId) return { ok: false, reason: 'already_on_job' };
  if (offer.expiresAt && new Date(offer.expiresAt).getTime() + 5000 < Date.now()) return { ok: false, reason: 'expired' };
  return acceptOffer(offer, o);
}

async function loadJob(ctx: Ctx) {
  const o = await myOfficer(ctx);
  const c = await db();
  const offer = must(await c.models.Offer.get({ id: String(ctx.args.offerId) }));
  if (!offer || (offer.owner !== o.id && !ctx.isAdmin)) throw new UserError('not_found');
  const report = must(await c.models.Report.get({ id: offer.reportId }));
  if (!report) throw new UserError('report_expired');
  return { o, offer, report, c };
}

async function releaseOfficer(o: M<'OfficerProfile'>, completed: boolean, coldNight: boolean) {
  const c = await db();
  const night = nightOf(nowIso());
  const streak = completed ? (o.lastJobNight === night ? o.nightStreak ?? 1 : (o.nightStreak ?? 0) + 1) : o.nightStreak ?? 0;
  must(
    await c.models.OfficerProfile.update({
      id: o.id, activeJobId: null,
      ...(completed
        ? { jobsCompleted: (o.jobsCompleted ?? 0) + 1, coldJobs: (o.coldJobs ?? 0) + (coldNight ? 1 : 0), nightStreak: streak, lastJobNight: night }
        : {}),
    }),
  );
}

async function writeOutcome(report: M<'Report'>, offer: M<'Offer'>, fields: { wishes: string[]; actions: string[]; status: string; shelterId?: string | null; unmetBed?: boolean }) {
  const c = await db();
  const now = nowIso();
  must(
    await c.models.Outcome.create({
      reportId: report.id, geohash6: report.geohash6, personWish: fields.wishes, actionTaken: fields.actions, shelterId: fields.shelterId ?? null,
      blanketsGiven: offer.blanketsGiven ?? 0, peopleCount: report.peopleCount, minutesToDispatch: minutesBetween(report.createdAt, report.assignedAt),
      minutesToArrival: minutesBetween(report.createdAt, report.arrivedAt ?? offer.arrivedAt), nightMinTempC: report.nightMinTempC, needs: report.observedNeeds,
      status: fields.status, unmetBed: fields.unmetBed ?? false, hourOfNight: istHour(report.createdAt), createdAt: now,
    }),
  );
}

const SUMMARY: Record<string, [string, string]> = {
  blanket: ['blanket', 'कंबल'], shelter: ['shelter bed', 'रैन बसेरा बिस्तर'], food: ['food or tea', 'खाना-चाय'], medical: ['medical help', 'डॉक्टर की मदद'],
  left_alone: ['respected their wish to stay', 'उनकी मर्ज़ी का सम्मान किया'], declined: ['declined help', 'मदद से इनकार'],
};

export async function jobAction(ctx: Ctx) {
  const { o, offer, report, c } = await loadJob(ctx);
  const action = String(ctx.args.action);
  const now = nowIso();
  const state = await systemState();

  switch (action) {
    case 'ARRIVED': {
      must(await c.models.Offer.update({ id: offer.id, jobStatus: 'ARRIVED', arrivedAt: now }));
      must(await c.models.Report.update({ id: report.id, status: 'ARRIVED', arrivedAt: now, officerLat: o.lat, officerLng: o.lng, etaMinutes: 0 }));
      if (report.owner) {
        await notify(report.owner, {
          kind: 'arrived', link: `/report/${report.id}`, titleEn: 'The officer has arrived', titleHi: 'कार्यकर्ता पहुँच गए हैं',
          bodyEn: 'If you are still there, share your 4-digit code with them.', bodyHi: 'अगर आप वहीं हैं तो उन्हें अपना 4 अंकों का कोड बताएँ।',
        });
      }
      return { ok: true };
    }
    case 'HANDOVER': {
      const secret = must(await c.models.HandoverSecret.get({ id: report.id }));
      if (!secret || secret.code !== str(ctx.args.code, 4)) return { ok: false, error: 'wrong_code' };
      must(await c.models.Offer.update({ id: offer.id, jobStatus: 'HANDED_OVER', reporterPresent: true }));
      must(await c.models.Report.update({ id: report.id, status: 'HANDED_OVER', verified: true, outcome: 'handover_code' }));
      return { ok: true, verified: true };
    }
    case 'FOUND': {
      must(await c.models.Offer.update({ id: offer.id, jobStatus: 'HANDED_OVER', reporterPresent: false }));
      must(await c.models.Report.update({ id: report.id, status: 'HANDED_OVER', verified: true, outcome: 'found_without_reporter' }));
      return { ok: true, verified: true };
    }
    case 'NOT_FOUND': {
      must(await c.models.Offer.update({ id: offer.id, status: 'DONE', jobStatus: 'NOT_FOUND' }));
      must(await c.models.Report.update({ id: report.id, status: 'NOT_FOUND', resolvedAt: now, outcome: 'not_found' }));
      if (report.owner) {
        await applyTrust(report.owner, 'NOT_FOUND');
        await notify(report.owner, {
          kind: 'not_found', link: `/report/${report.id}`, titleEn: "The officer couldn't find anyone", titleHi: 'कार्यकर्ता को वहाँ कोई नहीं मिला',
          bodyEn: 'People move — this never counts against you. Thank you for caring.', bodyHi: 'लोग जगह बदल लेते हैं — इसका आप पर कोई असर नहीं पड़ता। परवाह करने के लिए धन्यवाद।',
        });
      }
      await writeOutcome(report, offer, { wishes: [], actions: ['none'], status: 'NOT_FOUND' });
      await releaseOfficer(o, false, !!state.coldNightMode);
      return { ok: true };
    }
    case 'FALSE_REPORT': {
      const reason = str(ctx.args.reason, 80);
      const note = str(ctx.args.note, 280);
      if (!reason || note.length < 5) return { ok: false, error: 'reason_and_note_required' };
      const arrived = offer.arrivedAt ?? report.arrivedAt;
      const minWait = report.demo ? 0 : TRUST.falseMarkMinMinutesAfterArrival * 60_000;
      if (!arrived || Date.now() - new Date(arrived).getTime() < minWait) return { ok: false, error: 'search_first', waitSeconds: TRUST.falseMarkMinMinutesAfterArrival * 60 };
      must(await c.models.Offer.update({ id: offer.id, status: 'DONE', jobStatus: 'FALSE_REPORT' }));
      must(await c.models.Report.update({ id: report.id, status: 'FALSE_REPORT', resolvedAt: now, falseReason: `${reason}: ${note}`, outcome: 'false_report' }));
      if (report.owner) {
        const next = await applyTrust(report.owner, 'FALSE_REPORT');
        await notify(report.owner, {
          kind: 'false_report', link: `/report/${report.id}`, titleEn: 'An officer marked your report as not genuine', titleHi: 'कार्यकर्ता ने आपकी रिपोर्ट को सही नहीं माना',
          bodyEn: `Reason: ${reason}. If this is wrong, you can appeal once from the report page. Trust score now ${next.trustScore}.`,
          bodyHi: `कारण: ${reason}। अगर यह ग़लत है तो रिपोर्ट पेज से एक बार अपील कर सकते हैं। भरोसा अंक अब ${next.trustScore}।`,
        });
      }
      await writeOutcome(report, offer, { wishes: [], actions: ['none'], status: 'FALSE_REPORT' });
      await releaseOfficer(o, false, !!state.coldNightMode);
      // Flag repeated false-marking by one officer.
      const since = Date.now() - TRUST.officerFalseMarkFlagDays * 86_400_000;
      const mine = await listAll((nextToken) => c.models.Offer.list({ filter: { owner: { eq: o.id }, jobStatus: { eq: 'FALSE_REPORT' } }, nextToken, limit: 500 }));
      const recent = mine.filter((x) => new Date(x.updatedAt).getTime() >= since).length;
      if (recent >= TRUST.officerFalseMarkFlagCount) {
        await adminAlert({
          kind: 'officer_false_pattern', refId: o.id, link: '/admin', titleEn: 'Officer false-marking pattern', titleHi: 'कार्यकर्ता द्वारा बार-बार ग़लत रिपोर्ट का निशान',
          bodyEn: `${o.displayName ?? o.id} (${o.ngoName ?? ''}) marked ${recent} reports false in ${TRUST.officerFalseMarkFlagDays} days. Please review.`,
          bodyHi: `${o.displayName ?? o.id} (${o.ngoName ?? ''}) ने ${TRUST.officerFalseMarkFlagDays} दिनों में ${recent} रिपोर्ट ग़लत बताईं। कृपया जाँच करें।`,
        });
      }
      return { ok: true };
    }
    case 'GIVE_BLANKET': {
      const count = int(ctx.args.count, 1, 20, 1);
      const batchCode = str(ctx.args.batchCode, 40);
      must(await c.models.OfficerProfile.update({ id: o.id, blanketsInHand: Math.max(0, (o.blanketsInHand ?? 0) - count) }));
      must(await c.models.Offer.update({ id: offer.id, blanketsGiven: (offer.blanketsGiven ?? 0) + count }));
      let journey = null;
      if (batchCode) {
        const { deliverFromBatch } = await import('./donor');
        journey = await deliverFromBatch(batchCode, count, { geohash6: report.geohash6, placeName: report.landmark ?? '', kind: 'officer' }).catch((e: Error) => ({ error: e.message }));
      }
      return { ok: true, blanketsGiven: (offer.blanketsGiven ?? 0) + count, journey };
    }
    case 'HOLD_BED': {
      const shelterId = str(ctx.args.shelterId, 80);
      const beds = int(ctx.args.beds, 1, 10, report.peopleCount);
      const s = must(await c.models.Shelter.get({ id: shelterId }));
      if (!s || !s.openTonight) return { ok: false, error: 'shelter_closed' };
      if (freeBeds(s) < beds) return { ok: false, error: 'no_beds' };
      if (offer.holdId) {
        const prev = must(await c.models.BedHold.get({ id: offer.holdId }));
        if (prev && prev.status === 'ACTIVE') await releaseHold(prev, 'CANCELLED');
      }
      const expiresAt = new Date(Date.now() + HOLD_MINUTES * 60_000).toISOString();
      const hold = must(
        await c.models.BedHold.create({
          shelterId, reportId: report.id, managerOwner: s.managerUserId, beds, needs: report.observedNeeds, officerName: (o.displayName ?? '').split(' ')[0],
          officerNgo: o.ngoName, landmark: report.landmark, etaMinutes: null, expiresAt, status: 'ACTIVE',
        }),
      )!;
      must(await c.models.Shelter.update({ id: s.id, bedsHeld: (s.bedsHeld ?? 0) + beds, lastUpdatedAt: now }));
      must(
        await c.models.Offer.update({
          id: offer.id, holdId: hold.id, holdShelterName: s.nameEn, holdShelterLat: s.lat, holdShelterLng: s.lng, holdExpiresAt: expiresAt, jobStatus: 'GUIDING',
        }),
      );
      must(await c.models.Report.update({ id: report.id, shelterName: s.nameEn }));
      if (s.managerUserId) {
        await notify(s.managerUserId, {
          kind: 'incoming', link: '/manager', titleEn: `Incoming: ${beds} ${beds === 1 ? 'person' : 'people'}`, titleHi: `आ रहे हैं: ${beds} लोग`,
          bodyEn: `${o.ngoName ?? 'An officer'} is guiding them from ${report.landmark}. Bed held for 45 min.`,
          bodyHi: `${o.ngoName ?? 'कार्यकर्ता'} उन्हें ${report.landmark} से ला रहे हैं। बिस्तर 45 मिनट के लिए रोका गया है।`,
        });
      }
      return { ok: true, holdId: hold.id, expiresAt, shelter: { id: s.id, nameEn: s.nameEn, nameHi: s.nameHi, lat: s.lat, lng: s.lng } };
    }
    case 'COMPLETE': {
      const wishes = ((ctx.args.wishes as string[] | null) ?? []).filter((w) => Object.keys(SUMMARY).includes(w));
      const gratitude = str(ctx.args.gratitude, 200);
      const actions: string[] = [];
      if ((offer.blanketsGiven ?? 0) > 0) actions.push('blanket_given');
      if (offer.holdId) actions.push('guided_to_shelter');
      if (wishes.includes('medical')) actions.push('referred_112');
      if (!actions.length) actions.push('none');
      const verified = report.verified || ['HANDED_OVER', 'ARRIVED'].includes(report.status ?? '');
      must(await c.models.Offer.update({ id: offer.id, status: 'DONE', jobStatus: 'RESOLVED' }));
      must(
        await c.models.Report.update({
          id: report.id, status: 'RESOLVED', resolvedAt: now, wishes, verified, gratitude: gratitude || null,
          outcome: report.outcome ?? (verified ? 'found_without_reporter' : 'resolved'),
        }),
      );
      const unmetBed = wishes.includes('shelter') && !offer.holdId;
      await writeOutcome(report, offer, { wishes, actions, status: 'RESOLVED', shelterId: null, unmetBed });
      await releaseOfficer(o, true, (report.nightMinTempC ?? 12) < 10);

      // Officer points + titles.
      await award(o.id, 'officer_job', { reportId: report.id, geohash5: report.geohash6.slice(0, 5), placeName: report.landmark, nightMinTempC: report.nightMinTempC });
      const titles = officerTitles((o.jobsCompleted ?? 0) + 1, (o.coldJobs ?? 0) + ((report.nightMinTempC ?? 12) < 8 ? 1 : 0));

      // Reporter: trust + a star in their Night Sky (only for verified outcomes).
      const parts = wishes.map((w) => SUMMARY[w]).filter(Boolean);
      const blanketTxt = (offer.blanketsGiven ?? 0) > 0 ? [[`${offer.blanketsGiven} blanket(s)`, `${offer.blanketsGiven} कंबल`]] : [];
      const summaryEn = [...blanketTxt.map((x) => x[0]), ...parts.filter((p) => p[0] !== 'blanket').map((p) => p[0])].join(', ') || 'help reached';
      const summaryHi = [...blanketTxt.map((x) => x[1]), ...parts.filter((p) => p[1] !== 'कंबल').map((p) => p[1])].join(', ') || 'मदद पहुँची';
      if (report.owner && verified) {
        await applyTrust(report.owner, 'VERIFIED');
        await award(report.owner, report.outcome === 'handover_code' ? 'handover_code' : 'verified_report', {
          reportId: report.id, geohash5: report.geohash6.slice(0, 5), placeName: report.landmark, nightMinTempC: report.nightMinTempC,
          summaryEn, summaryHi, gratitude: gratitude || null,
        });
        await notify(report.owner, {
          kind: 'resolved', link: `/report/${report.id}`, titleEn: 'Help reached them. Thank you.', titleHi: 'मदद पहुँच गई। धन्यवाद।',
          bodyEn: `Outcome: ${summaryEn}. A new star is lit in your Night Sky.`, bodyHi: `नतीजा: ${summaryHi}। आपके रात के आसमान में एक नया तारा जुड़ा।`,
        });
      }
      return { ok: true, titles };
    }
    default:
      throw new UserError('unknown_action');
  }
}

export async function releaseHold(hold: M<'BedHold'>, status: 'EXPIRED' | 'CANCELLED' | 'USED') {
  const c = await db();
  const s = must(await c.models.Shelter.get({ id: hold.shelterId }));
  must(await c.models.BedHold.update({ id: hold.id, status }));
  if (!s) return;
  const upd: Record<string, unknown> = { id: s.id, bedsHeld: Math.max(0, (s.bedsHeld ?? 0) - hold.beds), lastUpdatedAt: nowIso() };
  if (status === 'USED') upd.bedsOccupied = Math.min(s.bedsTotal, s.bedsOccupied + hold.beds);
  must(await c.models.Shelter.update(upd as never));
  if (status === 'USED') {
    await c.models.OccupancyLog.create({
      shelterId: s.id, bedsOccupied: upd.bedsOccupied as number, bedsTotal: s.bedsTotal, blanketsInStock: s.blanketsInStock, source: 'arrival', at: nowIso(),
    });
  }
}

/** Nearest shelters with free beds that match the person (category rules), ranked by route ETA + quality. */
export async function shelterOptions(ctx: Ctx) {
  const { offer, report } = await loadJob(ctx);
  const beds = int(ctx.args.beds, 1, 10, report.peopleCount);
  const shelters = (await allShelters()) as (M<'Shelter'> & ShelterLite)[];
  const prelim = matchShelters(shelters, report.lat, report.lng, report.observedNeeds?.filter(Boolean) as string[] ?? [], beds).slice(0, 8);
  const etaById: Record<string, number> = {};
  try {
    const etas = await etaFromOne({ lat: report.lat, lng: report.lng }, prelim, 'Car');
    etas.forEach((m, i) => { if (m !== null) etaById[prelim[i].id] = m; });
  } catch (e) {
    console.warn('route matrix failed for shelters', (e as Error).message);
  }
  const ranked = matchShelters(prelim, report.lat, report.lng, report.observedNeeds?.filter(Boolean) as string[] ?? [], beds, etaById).slice(0, 6);
  return {
    offerId: offer.id,
    beds,
    shelters: ranked.map((s) => ({
      id: s.id, nameEn: s.nameEn, nameHi: s.nameHi, area: s.area, category: s.category, lat: s.lat, lng: s.lng, free: s.free,
      etaMinutes: s.etaMinutes, etaSource: etaById[s.id] != null ? 'route' : 'estimate', distanceKm: Math.round(s.distanceKm * 10) / 10,
      qualityScore: s.qualityScore, hasHotWater: s.hasHotWater, womenStaff: s.womenStaff, blanketsInStock: s.blanketsInStock,
    })),
    trustCheck: report.owner ? (await trustOf(report.owner)).priorityTier : null,
  };
}
