import { createHash, randomBytes } from 'node:crypto';
import { db, must, listAll, nowIso } from '../_lib/data';
import { systemState, award, notify } from '../_lib/core';
import { classifyText, themeCounts } from '../../../shared/parsers';
import { qualityScore, RATING_KEYS, type RatingKey } from '../../../shared/quality';
import { geohash } from '../../../shared/geo';
import { releaseHold } from './officer';
import { type Ctx, UserError, requireUser, str, int, parseJson } from './ctx';
import { classifyWithAi } from './moderation';

export const hashKey = (key: string) => createHash('sha256').update(key).digest('hex');

async function managedShelter(ctx: Ctx, shelterId: string) {
  const sub = requireUser(ctx);
  const c = await db();
  const s = must(await c.models.Shelter.get({ id: shelterId }));
  if (!s) throw new UserError('not_found');
  if (!ctx.isAdmin && s.managerUserId !== sub) throw new UserError('not_your_shelter');
  return s;
}

/** Shared by the manager console and the REST endpoint. Writes an OccupancyLog on every save. */
export async function applyOccupancy(
  shelterId: string,
  input: { bedsOccupied?: number | null; blanketsInStock?: number | null; bedsTotal?: number | null; openTonight?: boolean | null; markFull?: boolean | null;
    hasHotWater?: boolean | null; hasToilet?: boolean | null; womenStaff?: boolean | null; open24h?: boolean | null },
  source: string,
) {
  const c = await db();
  const s = must(await c.models.Shelter.get({ id: shelterId }));
  if (!s) throw new UserError('not_found');
  const bedsTotal = input.bedsTotal != null ? Math.max(0, Math.min(2000, Math.round(input.bedsTotal))) : s.bedsTotal;
  let bedsOccupied = input.bedsOccupied != null ? Math.max(0, Math.min(bedsTotal, Math.round(input.bedsOccupied))) : Math.min(s.bedsOccupied, bedsTotal);
  if (input.markFull) bedsOccupied = Math.max(0, bedsTotal - (s.bedsHeld ?? 0));
  const blanketsInStock = input.blanketsInStock != null ? Math.max(0, Math.min(100000, Math.round(input.blanketsInStock))) : s.blanketsInStock;
  const now = nowIso();
  const upd = must(
    await c.models.Shelter.update({
      id: s.id, bedsTotal, bedsOccupied, blanketsInStock, lastUpdatedAt: now,
      ...(input.openTonight != null ? { openTonight: input.openTonight } : {}),
      ...(input.hasHotWater != null ? { hasHotWater: input.hasHotWater } : {}),
      ...(input.hasToilet != null ? { hasToilet: input.hasToilet } : {}),
      ...(input.womenStaff != null ? { womenStaff: input.womenStaff } : {}),
      ...(input.open24h != null ? { open24h: input.open24h } : {}),
    }),
  );
  must(await c.models.OccupancyLog.create({ shelterId: s.id, bedsOccupied, bedsTotal, blanketsInStock, source, at: now }));
  return upd!;
}

export async function managerUpdate(ctx: Ctx) {
  const s = await managedShelter(ctx, String(ctx.args.shelterId));
  const a = ctx.args as Record<string, number | boolean | null>;
  const upd = await applyOccupancy(s.id, a as never, str(ctx.args.source, 20) || 'console');

  // Shelter update on time: before 21:00 IST on cold nights → points.
  const state = await systemState();
  const hourIst = (new Date().getUTCHours() * 60 + new Date().getUTCMinutes() + 330) / 60 % 24;
  let pointsAwarded = false;
  if (state.coldNightMode && hourIst >= 12 && hourIst < 21 && ctx.sub) {
    const c = await db();
    const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
    const already = await listAll((nextToken) =>
      c.models.Reward.list({ filter: { owner: { eq: ctx.sub! }, kind: { eq: 'shelter_update_on_time' }, createdAt: { beginsWith: today } }, nextToken, limit: 50 }),
    ).catch(() => []);
    if (!already.length) {
      await award(ctx.sub, 'shelter_update_on_time', { geohash5: (s.geohash6 ?? geohash(s.lat, s.lng)).slice(0, 5), placeName: s.nameEn, summaryEn: 'Beds updated before 9 PM', summaryHi: 'रात 9 बजे से पहले बिस्तर अपडेट' });
      pointsAwarded = true;
    }
  }
  return { ok: true, shelter: upd, pointsAwarded };
}

export async function holdAction(ctx: Ctx) {
  const c = await db();
  const hold = must(await c.models.BedHold.get({ id: String(ctx.args.holdId) }));
  if (!hold) throw new UserError('not_found');
  await managedShelter(ctx, hold.shelterId);
  if (hold.status !== 'ACTIVE') return { ok: false, status: hold.status };
  const action = String(ctx.args.action);
  if (action === 'ARRIVED') {
    await releaseHold(hold, 'USED');
    const offers = await listAll((nextToken) => c.models.Offer.offersByReport({ reportId: hold.reportId }, { nextToken }));
    const job = offers.find((o) => o.holdId === hold.id);
    if (job?.owner) {
      await notify(job.owner, {
        kind: 'arrival', link: '/officer', titleEn: 'Arrived safely at the shelter', titleHi: 'रैन बसेरे में सुरक्षित पहुँच गए',
        bodyEn: 'The shelter manager confirmed arrival. You can complete the job.', bodyHi: 'प्रबंधक ने पहुँचने की पुष्टि की। अब आप काम पूरा कर सकते हैं।',
      });
      await c.models.Offer.update({ id: job.id, jobStatus: 'AT_SHELTER' });
    }
    return { ok: true };
  }
  if (action === 'NO_SHOW') {
    await releaseHold(hold, 'CANCELLED');
    return { ok: true };
  }
  throw new UserError('unknown_action');
}

/** Returns a new plaintext key once; only its SHA-256 hash is stored. */
export async function rotateShelterKey(ctx: Ctx) {
  const s = await managedShelter(ctx, String(ctx.args.shelterId));
  const c = await db();
  const key = `wrk_${randomBytes(18).toString('base64url')}`;
  const existing = must(await c.models.ShelterKey.get({ id: s.id }));
  if (existing) must(await c.models.ShelterKey.update({ id: s.id, keyHash: hashKey(key), createdAt: nowIso() }));
  else must(await c.models.ShelterKey.create({ id: s.id, keyHash: hashKey(key), createdAt: nowIso() }));
  return { ok: true, shelterId: s.id, apiKey: key };
}

export async function recomputeShelterQuality(shelterId: string) {
  const c = await db();
  const fb = await listAll((nextToken) => c.models.Feedback.feedbackBySubject({ subjectId: shelterId }, { nextToken, limit: 1000 }));
  const now = new Date();
  const recent = fb.filter((f) => now.getTime() - new Date(f.createdAt ?? 0).getTime() <= 60 * 86_400_000);
  const q = qualityScore(recent.map((f) => ({ ratings: f.ratings as never, createdAt: f.createdAt ?? new Date().toISOString() })), now);
  const avg = (k: RatingKey) => {
    const vals = recent.map((f) => (f.ratings as Record<string, number | null> | null)?.[k]).filter((v): v is number => typeof v === 'number');
    return vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100 : null;
  };
  const themes = themeCounts(recent.map((f) => f.comment ?? '').filter(Boolean));
  must(
    await c.models.Shelter.update({
      id: shelterId, qualityScore: q, ratingSanitation: avg('sanitation'), ratingSafety: avg('safety'), feedbackCount: recent.length, themes: JSON.stringify(themes),
    }),
  );
  return q;
}

export async function submitFeedback(ctx: Ctx) {
  const c = await db();
  const subjectType = ['shelter', 'officer', 'app'].includes(String(ctx.args.subjectType)) ? (String(ctx.args.subjectType) as 'shelter') : 'app';
  const subjectId = str(ctx.args.subjectId, 80);
  if (subjectType === 'shelter') {
    const s = must(await c.models.Shelter.get({ id: subjectId }));
    if (!s) throw new UserError('not_found');
  }
  const raw = parseJson<Record<string, unknown>>(ctx.args.ratings, {});
  const ratings: Partial<Record<RatingKey, number>> = {};
  for (const k of RATING_KEYS) {
    const v = Number(raw[k]);
    if (Number.isFinite(v) && v >= 1 && v <= 5) ratings[k] = Math.round(v);
  }
  const comment = str(ctx.args.comment, 600);
  const cls = comment ? await classifyWithAi(comment) : { sentiment: 'NEUTRAL', toxic: false, uncertain: false, reasons: [] as string[] };
  const collectedBy = (['self', 'officer_assisted', 'qr'].includes(String(ctx.args.collectedBy)) ? String(ctx.args.collectedBy) : ctx.sub ? 'self' : 'qr') as 'self' | 'officer_assisted' | 'qr';
  const themes = Object.entries(themeCounts(comment ? [comment] : [])).filter(([, n]) => n > 0).map(([k]) => k);
  must(
    await c.models.Feedback.create({
      authorId: ctx.sub, authorRole: ctx.groups.find((g) => g !== 'CITIZEN') ?? (ctx.sub ? 'CITIZEN' : 'guest'), subjectType, subjectId, ratings,
      comment: cls.toxic ? null : comment || null, language: str(ctx.args.language, 5) || 'en', sentiment: cls.sentiment, toxicityFlag: cls.toxic, themes,
      collectedBy, createdAt: nowIso(),
    }),
  );
  const quality = subjectType === 'shelter' ? await recomputeShelterQuality(subjectId) : null;
  if (collectedBy === 'officer_assisted' && ctx.sub && ctx.groups.includes('OFFICER')) {
    await award(ctx.sub, 'survey_collected', { summaryEn: 'Feedback collected', summaryHi: 'राय दर्ज की' });
  }
  return { ok: true, qualityScore: quality, commentHidden: cls.toxic };
}

export async function submitSurvey(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const survey = must(await c.models.Survey.get({ id: String(ctx.args.surveyId) }));
  if (!survey) throw new UserError('not_found');
  const lat = ctx.args.lat as number | null;
  const lng = ctx.args.lng as number | null;
  must(
    await c.models.SurveyResponse.create({
      surveyId: survey.id, respondentType: str(ctx.args.respondentType, 30), answers: JSON.stringify(parseJson(ctx.args.answers, {})),
      geohash6: lat != null && lng != null ? geohash(lat, lng) : null, collectedByOfficerId: ctx.groups.includes('OFFICER') ? sub : null, createdAt: nowIso(),
    }),
  );
  let points = 0;
  if (ctx.groups.includes('OFFICER') || ctx.isAdmin) {
    const r = await award(sub, 'survey_collected', { summaryEn: 'Survey collected', summaryHi: 'सर्वे पूरा किया' });
    points = r?.points ?? 0;
  }
  return { ok: true, points };
}

export async function shelterPublic(ctx: Ctx) {
  const c = await db();
  const s = must(await c.models.Shelter.get({ id: String(ctx.args.shelterId) }));
  if (!s) return { ok: false };
  return {
    ok: true,
    shelter: {
      id: s.id, nameEn: s.nameEn, nameHi: s.nameHi, area: s.area, category: s.category, qualityScore: s.qualityScore, feedbackCount: s.feedbackCount,
      ratingSanitation: s.ratingSanitation, ratingSafety: s.ratingSafety, themes: s.themes,
    },
  };
}


// SOS ────────────────────────────────────────────────────────────────────────
import { publishSos, sendEmail, escapeHtml } from '../_lib/aws';
import { adminAlert, onDutyOfficers } from '../_lib/core';
import { haversineKm } from '../../../shared/geo';

export async function triggerSos(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const lat = typeof ctx.args.lat === 'number' ? (ctx.args.lat as number) : null;
  const lng = typeof ctx.args.lng === 'number' ? (ctx.args.lng as number) : null;
  const profile = must(await c.models.UserProfile.get({ id: sub }));
  const officer = must(await c.models.OfficerProfile.get({ id: sub }));
  const role = ctx.groups.find((g) => g !== 'CITIZEN') ?? 'CITIZEN';
  let jobSummary: string | null = null;
  if (officer?.activeJobId) {
    const r = must(await c.models.Report.get({ id: officer.activeJobId }));
    if (r) jobSummary = `Active job: ${r.peopleCount} people near ${r.landmark} (status ${r.status})`;
  }
  const name = profile?.displayName ?? 'A WarmRoute user';
  const sos = must(
    await c.models.SosEvent.create({ owner: sub, userName: name, role, lat, lng, jobSummary, at: nowIso(), status: 'OPEN', emailsSent: 0, emailsFailed: 0 }),
  )!;
  const mapLink = lat != null && lng != null ? `https://www.google.com/maps?q=${lat},${lng}` : 'location not shared';
  const text = `SOS from ${name} (${role}) at ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST.\nLocation: ${mapLink}\n${jobSummary ?? ''}\nThey were shown the 112 dialer. Please check on them.`;
  const snsOk = await publishSos(`WarmRoute SOS — ${name}`, text);

  let sent = 0;
  let failed = 0;
  for (const contact of (profile?.emergencyContacts ?? []).filter((x) => x?.email)) {
    const r = await sendEmail([contact!.email!], `WarmRoute SOS from ${name}`, `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p><p>— WarmRoute (simulated hackathon deployment)</p>`, text);
    if (r.ok) sent++; else failed++;
  }
  must(await c.models.SosEvent.update({ id: sos.id, emailsSent: sent, emailsFailed: failed }));
  await adminAlert({
    kind: 'sos', refId: sos.id, link: '/admin', titleEn: `SOS: ${name}`, titleHi: `SOS: ${name}`,
    bodyEn: `${role} · ${mapLink}${jobSummary ? ` · ${jobSummary}` : ''}`, bodyHi: `${role} · ${mapLink}${jobSummary ? ` · ${jobSummary}` : ''}`,
  });
  let officersAlerted = 0;
  if (lat != null && lng != null) {
    for (const o of await onDutyOfficers()) {
      if (o.id === sub || o.lat == null || o.lng == null) continue;
      if (haversineKm(lat, lng, o.lat, o.lng) <= 3) {
        officersAlerted++;
        await notify(o.id, {
          kind: 'sos', link: '/officer', titleEn: 'SOS nearby', titleHi: 'पास में SOS',
          bodyEn: `${name} pressed SOS ${haversineKm(lat, lng, o.lat, o.lng).toFixed(1)} km from you. ${mapLink}`,
          bodyHi: `${name} ने आपसे ${haversineKm(lat, lng, o.lat, o.lng).toFixed(1)} किमी दूर SOS दबाया। ${mapLink}`,
        });
      }
    }
  }
  return { ok: true, sosId: sos.id, controlRoomAlerted: snsOk, contactsEmailed: sent, contactsFailed: failed, officersAlerted };
}

export async function updateSos(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const s = must(await c.models.SosEvent.get({ id: String(ctx.args.sosId) }));
  if (!s) throw new UserError('not_found');
  const action = String(ctx.args.action);
  if (action === 'CANCEL') {
    if (s.owner !== sub && !ctx.isAdmin) throw new UserError('not_yours');
    must(await c.models.SosEvent.update({ id: s.id, status: 'CLOSED' }));
    await publishSos(`WarmRoute SOS closed — ${s.userName}`, `${s.userName} marked themselves safe ("I'm safe now").`);
    return { ok: true };
  }
  if (action === 'ACK') {
    if (!ctx.isAdmin && !ctx.groups.includes('OFFICER')) throw new UserError('forbidden');
    must(await c.models.SosEvent.update({ id: s.id, status: 'ACKNOWLEDGED', acknowledgedBy: sub }));
    if (s.owner) {
      await notify(s.owner, {
        kind: 'sos_ack', link: '/home', titleEn: 'Your SOS was acknowledged', titleHi: 'आपका SOS देख लिया गया है',
        bodyEn: 'Someone from WarmRoute is responding. Keep 112 on if you are in danger.', bodyHi: 'वॉर्मरूट से कोई जवाब दे रहा है। ख़तरा हो तो 112 से बात जारी रखें।',
      });
    }
    return { ok: true };
  }
  if (action === 'CLOSE' && (ctx.isAdmin || ctx.groups.includes('OFFICER'))) {
    must(await c.models.SosEvent.update({ id: s.id, status: 'CLOSED' }));
    return { ok: true };
  }
  throw new UserError('unknown_action');
}

export async function openSos(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const all = await listAll((nextToken) => c.models.SosEvent.list({ filter: { status: { ne: 'CLOSED' } }, nextToken, limit: 500 }));
  let visible = all;
  if (!ctx.isAdmin) {
    const me = must(await c.models.OfficerProfile.get({ id: sub }));
    visible = all.filter((s) => me?.lat != null && s.lat != null && s.lng != null && haversineKm(me.lat!, me.lng!, s.lat, s.lng) <= 3);
  }
  return { events: visible.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '')) };
}
