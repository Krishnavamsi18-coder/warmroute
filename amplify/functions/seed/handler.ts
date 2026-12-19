import { deflateSync } from 'node:zlib';
import { randomBytes } from 'node:crypto';
import {
  CognitoIdentityProviderClient, AdminCreateUserCommand, AdminSetUserPasswordCommand, AdminAddUserToGroupCommand, AdminGetUserCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { db, must, listAll, nowIso, ttlIn, istHour } from '../_lib/data';
import { s3, bucketName } from '../_lib/aws';
import { systemState } from '../_lib/core';
import { geohash, haversineKm } from '../../../shared/geo';
import { allowedCategories } from '../../../shared/shelter-match';
import { initialTrust } from '../../../shared/trust-config';
import { type Ctx } from '../api/ctx';
import { createReport } from '../api/reports';
import { respondOffer, jobAction, shelterOptions, pushLocation } from '../api/officer';
import { holdAction, submitFeedback, recomputeShelterQuality, hashKey } from '../api/shelter';
import {
  SHELTERS, OFFICERS, CITIZENS, MOHALLAS, DEMO_PASSWORD, DEMO_DOMAIN, DEMO_LANDMARKS, NIGHT_TEMPS, FEEDBACK_COMMENTS, POSTS,
} from './seed-data';

const cognito = new CognitoIdentityProviderClient({ region: 'us-east-1' });
const lambda = new LambdaClient({ region: 'us-east-1' });
const poolId = () => process.env.AMPLIFY_AUTH_USERPOOL_ID ?? '';
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function pool<T>(items: T[], n: number, fn: (x: T, i: number) => Promise<unknown>) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k).catch((e) => console.warn('seed item failed', e?.message)); } }));
}

// ───────────────────────────── Users
async function ensureUser(email: string, name: string, groups: string[]): Promise<string> {
  let sub: string | undefined;
  try {
    const r = await cognito.send(new AdminCreateUserCommand({
      UserPoolId: poolId(), Username: email, MessageAction: 'SUPPRESS',
      UserAttributes: [{ Name: 'email', Value: email }, { Name: 'email_verified', Value: 'true' }, { Name: 'name', Value: name }],
    }));
    sub = r.User?.Attributes?.find((a) => a.Name === 'sub')?.Value;
  } catch (e) {
    if ((e as Error).name !== 'UsernameExistsException') throw e;
    const u = await cognito.send(new AdminGetUserCommand({ UserPoolId: poolId(), Username: email }));
    sub = u.UserAttributes?.find((a) => a.Name === 'sub')?.Value;
  }
  await cognito.send(new AdminSetUserPasswordCommand({ UserPoolId: poolId(), Username: email, Password: DEMO_PASSWORD, Permanent: true }));
  for (const g of ['CITIZEN', ...groups]) await cognito.send(new AdminAddUserToGroupCommand({ UserPoolId: poolId(), Username: email, GroupName: g }));
  return sub!;
}

async function upsertProfile(id: string, displayName: string, mohalla: string | null, trust?: Partial<ReturnType<typeof initialTrust>> & { warmthPoints?: number }) {
  const c = await db();
  const existing = must(await c.models.UserProfile.get({ id }));
  if (existing) await c.models.UserProfile.update({ id, displayName, mohalla });
  else await c.models.UserProfile.create({ id, owner: id, displayName, mohalla, preferredLanguage: 'en', emergencyContacts: [{ name: 'Control room (demo)', email: process.env.SES_FROM_EMAIL ?? null }] });
  const t = { ...initialTrust(), ...trust };
  const tExisting = must(await c.models.Trust.get({ id }));
  const rec = {
    id, owner: id, trustScore: t.trustScore, falseReportDates: t.falseReportDates, verifiedReportStreak: t.verifiedReportStreak, verifiedTotal: t.verifiedTotal,
    priorityTier: t.priorityTier, badges: t.badges, warmthPoints: trust?.warmthPoints ?? 0, mohalla, displayName,
  };
  if (tExisting) await c.models.Trust.update(rec); else await c.models.Trust.create(rec);
}

// ───────────────────────────── Tiny PNG generator for sample (face-less) ID documents
function png(width: number, height: number, paint: (x: number, y: number) => [number, number, number]) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y);
      const o = y * (width * 3 + 1) + 1 + x * 3;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b;
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf: Buffer) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const idCard = (hue: [number, number, number]) => png(320, 200, (x, y) => {
  if (y < 36) return hue;
  if (x > 20 && x < 100 && y > 56 && y < 156) return [200, 205, 215];
  if (x > 120 && x < 300 && (y % 24 < 6) && y > 60 && y < 170) return [90, 100, 120];
  return [245, 243, 236];
});
const letter = () => png(240, 320, (x, y) => (y < 30 ? [11, 20, 38] : x > 24 && x < 216 && y > 50 && y % 14 < 4 && y < 280 ? [120, 120, 130] : [252, 252, 250]));

// ───────────────────────────── Full seed
async function seedAll() {
  const c = await db();
  const t0 = Date.now();
  await c.models.SystemState.get({ id: 'state' }).then(async (r) => {
    const v = { coldNightMode: true, nightMinTempC: 4.6, checkedAt: nowIso(), quoteOfTheDayId: 3, aiEnabled: process.env.AI_ENABLED === 'true', demoRunning: false, demoStep: null };
    if (r.data) await c.models.SystemState.update({ id: 'state', ...v }); else await c.models.SystemState.create({ id: 'state', ...v });
  });

  // Users
  const admin = await ensureUser(`admin@${DEMO_DOMAIN}`, 'WarmRoute Admin', ['ADMIN']);
  await upsertProfile(admin, 'WarmRoute Admin', null);
  const authority = await ensureUser(`authority@${DEMO_DOMAIN}`, 'Delhi Urban Shelter Board (demo)', ['AUTHORITY']);
  await upsertProfile(authority, 'Delhi Urban Shelter Board (demo)', null);
  const donors = [] as string[];
  for (const [i, n] of ['Sharma Family Trust', 'NSS Unit, Hindu College'].entries()) {
    const id = await ensureUser(`donor${i + 1}@${DEMO_DOMAIN}`, n, ['DONOR']);
    await upsertProfile(id, n, MOHALLAS[i]);
    donors.push(id);
  }
  const citizens: string[] = [];
  for (const [i, n] of CITIZENS.entries()) {
    const id = await ensureUser(`citizen${i + 1}@${DEMO_DOMAIN}`, n, []);
    const tier = i === 13 ? { trustScore: 15, priorityTier: 'low' as const, falseReportDates: [1, 4, 9, 15].map((d) => new Date(Date.now() - d * 86_400_000).toISOString()) }
      : i === 1 ? { trustScore: 92, priorityTier: 'honor' as const, verifiedTotal: 14, verifiedReportStreak: 6 }
      : { trustScore: 60 + (i % 5) * 5, verifiedTotal: i % 5, verifiedReportStreak: i % 3 };
    await upsertProfile(id, n, MOHALLAS[i % MOHALLAS.length], tier);
    citizens.push(id);
  }

  // Shelters
  const existingShelters = await listAll((nextToken) => c.models.Shelter.list({ nextToken, limit: 500 }));
  const shelterIds: Record<string, string> = {};
  for (const s of SHELTERS) {
    const found = existingShelters.find((x) => x.nameEn === s.nameEn);
    const rec = {
      nameEn: s.nameEn, nameHi: s.nameHi, area: s.area, lat: s.lat, lng: s.lng, geohash6: geohash(s.lat, s.lng), category: s.category, bedsTotal: s.bedsTotal,
      bedsOccupied: s.bedsOccupied, bedsHeld: 0, blanketsInStock: s.blanketsInStock, hasHotWater: s.hasHotWater, hasToilet: s.hasToilet, womenStaff: s.womenStaff,
      open24h: s.open24h, openTonight: true, ngoName: s.ngo, qualityScore: s.baseQuality, lastUpdatedAt: new Date(Date.now() - rand(5, 100) * 60_000).toISOString(), simulated: true,
    };
    const r = found ? must(await c.models.Shelter.update({ id: found.id, ...rec })) : must(await c.models.Shelter.create(rec));
    shelterIds[s.key] = r!.id;
  }
  // Demo shelter API key for the REST endpoint (Yamuna Pushta).
  const demoKey = `wrk_demo_${randomBytes(9).toString('base64url')}`;
  const yk = must(await c.models.ShelterKey.get({ id: shelterIds.yamuna }));
  if (yk) await c.models.ShelterKey.update({ id: shelterIds.yamuna, keyHash: hashKey(demoKey), createdAt: nowIso() });
  else await c.models.ShelterKey.create({ id: shelterIds.yamuna, keyHash: hashKey(demoKey), createdAt: nowIso() });

  // Managers
  for (const [i, key] of (['yamuna', 'kashmere', 'nizamuddin'] as const).entries()) {
    const s = SHELTERS.find((x) => x.key === key)!;
    const id = await ensureUser(`manager${i + 1}@${DEMO_DOMAIN}`, `Manager, ${s.area}`, ['SHELTER_MANAGER']);
    await upsertProfile(id, ['Sunita Devi', 'Rakesh Kumar', 'Nasreen Begum'][i], s.area);
    await c.models.Shelter.update({ id: shelterIds[key], managerUserId: id });
  }

  // Officers
  const officerIds: string[] = [];
  for (const o of OFFICERS) {
    const id = await ensureUser(`officer${o.n}@${DEMO_DOMAIN}`, o.name, ['OFFICER']);
    await upsertProfile(id, o.name, null);
    const rec = {
      owner: id, displayName: o.name, ngoName: o.ngo, darpanId: `DL/20${10 + o.n}/0${(234560 + o.n * 7).toString().padStart(6, '0')}`, designation: 'Field officer',
      verificationStatus: 'APPROVED' as const, onDuty: o.simulated, dutyPartition: o.simulated ? 'ON' : 'OFF', lat: o.lat, lng: o.lng, geohash6: geohash(o.lat, o.lng),
      lastSeenAt: nowIso(), blanketsInHand: o.blankets, vehicleType: o.vehicle, activeJobId: null, rating: o.rating, jobsCompleted: 8 + o.n * 3, coldJobs: 4 + o.n * 2,
      nightStreak: 2 + (o.n % 4), simulated: o.simulated, language: o.n % 2 ? 'hi' : 'en',
    };
    const ex = must(await c.models.OfficerProfile.get({ id }));
    if (ex) await c.models.OfficerProfile.update({ id, ...rec }); else await c.models.OfficerProfile.create({ id, ...rec });
    officerIds.push(id);
  }

  // Pending applications with sample (face-less) documents
  for (const [i, a] of [{ name: 'Rahul Bisht', ngo: 'Saathi Night Patrol', darpan: 'DL/2019/0234567' }, { name: 'Kavya Iyer', ngo: 'Garmi Foundaton', darpan: 'DL-2021-55' }].entries()) {
    const id = await ensureUser(`applicant${i + 1}@${DEMO_DOMAIN}`, a.name, []);
    await upsertProfile(id, a.name, null);
    const prefix = `verification/sample-${id}`;
    const put = (k: string, body: Buffer) => s3.send(new PutObjectCommand({ Bucket: bucketName(), Key: `${prefix}/${k}`, Body: body, ContentType: 'image/png' }));
    await put('id-card.png', idCard(i ? [190, 80, 40] : [30, 90, 160]));
    await put('letter.png', letter());
    await put('selfie.png', png(200, 200, (x, y) => [180 + ((x * y) % 40), 170, 160]));
    const apps = await listAll((nextToken) => c.models.Application.list({ filter: { owner: { eq: id } }, nextToken }));
    if (!apps.length) {
      await c.models.Application.create({
        owner: id, kind: 'OFFICER', displayName: a.name, ngoName: a.ngo, darpanId: a.darpan, designation: 'Volunteer coordinator',
        idCardKey: `${prefix}/id-card.png`, letterKey: `${prefix}/letter.png`, selfieKey: `${prefix}/selfie.png`, status: 'PENDING', simulated: true,
        faceMatchScore: null,
        checklist: JSON.stringify([
          { id: 'darpan_format', labelEn: 'NGO Darpan ID format (XX/YYYY/NNNNNNN)', labelHi: 'NGO दर्पण ID का प्रारूप (XX/YYYY/NNNNNNN)', result: /^[A-Z]{2}\/\d{4}\/\d{7}$/.test(a.darpan) ? 'pass' : 'fail', detail: a.darpan },
          { id: 'face_match', labelEn: 'Selfie matches ID card photo (Rekognition)', labelHi: 'सेल्फ़ी ID कार्ड की फ़ोटो से मिलती है (Rekognition)', result: 'manual', detail: 'sample images contain no face — run verification to retry' },
          { id: 'docs_present', labelEn: 'ID card, letter and selfie uploaded', labelHi: 'ID कार्ड, पत्र और सेल्फ़ी अपलोड', result: 'pass' },
          { id: 'ngo_name_match', labelEn: 'Check: NGO name on ID card and letter matches the typed name', labelHi: 'जाँचें: ID कार्ड और पत्र पर NGO का नाम लिखे गए नाम से मेल खाता है', result: 'manual', detail: a.ngo },
          { id: 'letter_names_applicant', labelEn: 'Check: the letter names the applicant and is signed', labelHi: 'जाँचें: पत्र में आवेदक का नाम है और हस्ताक्षर हैं', result: 'manual', detail: a.name },
        ]),
      });
    }
  }

  // History: 28 nights of outcomes, rewards, occupancy logs and feedback (only if not seeded before).
  const already = await c.models.Outcome.list({ limit: 5 });
  let history = 0;
  if (!already.data.length) {
    const shelterList = SHELTERS.map((s) => ({ ...s, id: shelterIds[s.key] }));
    const hotspots = [shelterList[1], shelterList[4], shelterList[0], shelterList[14], shelterList[12], shelterList[3], shelterList[5]];
    const jobs: (() => Promise<unknown>)[] = [];
    for (let d = 27; d >= 0; d--) {
      const temp = NIGHT_TEMPS[27 - d];
      const n = Math.round(10 + (12 - temp) * 2.2 + rand(-3, 3));
      for (let k = 0; k < n; k++) {
        const hub = pick(hotspots);
        const lat = hub.lat + rand(-0.008, 0.008);
        const lng = hub.lng + rand(-0.008, 0.008);
        const hour = pick([20, 21, 22, 23, 23, 0, 0, 1, 1, 2, 3, 4, 5]);
        const at = new Date(Date.now() - d * 86_400_000);
        at.setUTCHours((hour + 24 - 5) % 24, Math.floor(rand(0, 30)), 0, 0);
        if (hour < 12) at.setTime(at.getTime() + 86_400_000);
        if (at.getTime() > Date.now()) at.setTime(at.getTime() - 86_400_000);
        const needs = [pick(['no_blanket', 'elderly', 'woman', 'child', 'unwell', 'no_blanket'])];
        const statusRoll = Math.random();
        const status = statusRoll < 0.84 ? 'RESOLVED' : statusRoll < 0.95 ? 'NOT_FOUND' : 'FALSE_REPORT';
        const wantsShelter = status === 'RESOLVED' && Math.random() < 0.45;
        const nearFull = ['aiims', 'kashmere', 'yamuna', 'chandni'].includes(hub.key);
        const unmet = wantsShelter && nearFull && temp < 6 && Math.random() < 0.6;
        const blankets = status === 'RESOLVED' && Math.random() < 0.8 ? 1 + Math.floor(rand(0, 2)) : 0;
        const people = Math.random() < 0.75 ? 1 : 2 + Math.floor(rand(0, 2));
        const dispatch = Math.round(rand(0.4, temp < 5 ? 6 : 4) * 10) / 10;
        const arrival = Math.round((dispatch + rand(6, 22)) * 10) / 10;
        const actions = status !== 'RESOLVED' ? ['none'] : [...(blankets ? ['blanket_given'] : []), ...(wantsShelter && !unmet ? ['guided_to_shelter'] : [])];
        jobs.push(() => c.models.Outcome.create({
          reportId: `hist-${d}-${k}`, geohash6: geohash(lat, lng), personWish: status === 'RESOLVED' ? [...(blankets ? ['blanket'] : []), ...(wantsShelter ? ['shelter'] : []), ...(Math.random() < 0.1 ? ['left_alone'] : [])] : [],
          actionTaken: actions.length ? actions : ['none'], shelterId: wantsShelter && !unmet ? pick(shelterList.filter((s) => !['aiims', 'kashmere', 'yamuna'].includes(s.key))).id : null,
          blanketsGiven: blankets, peopleCount: people, minutesToDispatch: dispatch, minutesToArrival: arrival, nightMinTempC: temp, needs, status, unmetBed: unmet,
          hourOfNight: istHour(at.toISOString()), createdAt: at.toISOString(), simulated: true,
        }));
        if (status === 'RESOLVED' && Math.random() < 0.55) {
          const who = pick(citizens.filter((_, i) => i !== 13));
          jobs.push(() => c.models.Reward.create({
            owner: who, kind: Math.random() < 0.6 ? 'handover_code' : 'verified_report', points: Math.round((Math.random() < 0.6 ? 15 : 10) * (1 + Math.max(0, 12 - temp) * 0.1)),
            reason: 'history', reportId: `hist-${d}-${k}`, geohash5: geohash(lat, lng).slice(0, 5), placeName: hub.area, nightMinTempC: temp,
            summaryEn: [blankets ? `${blankets} blanket(s)` : '', wantsShelter && !unmet ? 'shelter bed' : ''].filter(Boolean).join(', ') || 'help reached',
            summaryHi: [blankets ? `${blankets} कंबल` : '', wantsShelter && !unmet ? 'रैन बसेरा बिस्तर' : ''].filter(Boolean).join(', ') || 'मदद पहुँची',
            gratitude: Math.random() < 0.25 ? pick(['He said the blanket was the first warm thing in days.', 'Woh boli — bachchon ko aaj neend aayegi.', 'Thank you for not walking past.']) : null,
            mohalla: MOHALLAS[citizens.indexOf(who) % MOHALLAS.length], createdAt: at.toISOString(),
          }));
        }
      }
      // occupancy logs: two per shelter per night
      for (const s of shelterList) {
        for (const h of [19, 23]) {
          const at = new Date(Date.now() - d * 86_400_000);
          at.setUTCHours((h + 24 - 5) % 24, 30, 0, 0);
          const fill = Math.min(1, (s.bedsOccupied / s.bedsTotal) * (0.75 + (12 - temp) * 0.03) * (h === 23 ? 1.08 : 0.9));
          jobs.push(() => c.models.OccupancyLog.create({ shelterId: s.id, bedsOccupied: Math.round(s.bedsTotal * fill), bedsTotal: s.bedsTotal, blanketsInStock: Math.max(5, Math.round(s.blanketsInStock * rand(0.8, 1.4))), source: 'history', at: at.toISOString() }));
        }
      }
      // feedback: ~5 per night
      for (let f = 0; f < 5; f++) {
        const s = pick(shelterList);
        const [comment] = pick(FEEDBACK_COMMENTS);
        const q = s.baseQuality;
        const r = (bias = 0) => Math.max(1, Math.min(5, Math.round(q + bias + rand(-1.2, 1.2))));
        const at = new Date(Date.now() - d * 86_400_000 - rand(0, 10) * 3600_000).toISOString();
        jobs.push(() => c.models.Feedback.create({
          authorRole: pick(['guest', 'CITIZEN', 'OFFICER']), subjectType: 'shelter', subjectId: s.id,
          ratings: { cleanliness: r(), sanitation: r(-0.3), safety: r(), warmth: r(), staffBehaviour: r(0.2), food: r() }, comment, language: /[\u0900-\u097F]/.test(comment) ? 'hi' : 'en',
          sentiment: 'NEUTRAL', toxicityFlag: false, collectedBy: pick(['qr', 'officer_assisted', 'self']), createdAt: at, simulated: true,
        }));
      }
    }
    // Drives, batches and journeys
    const driveDefs = [
      { donor: 0, title: 'Sharma Family Trust — Yamuna Pushta night drive', blankets: 500, delivered: 312, zones: ['Yamuna Pushta', 'Kashmere Gate'], days: -3 },
      { donor: 1, title: 'Hindu College NSS — Old Delhi blankets', blankets: 200, delivered: 200, zones: ['Chandni Chowk', 'Jama Masjid'], days: -10 },
      { donor: 1, title: 'NSS winter drive — AIIMS & Lajpat Nagar', blankets: 150, delivered: 0, zones: ['AIIMS', 'Lajpat Nagar'], days: 2 },
    ];
    for (const d of driveDefs) {
      jobs.push(async () => {
        const drive = must(await c.models.DriveEvent.create({
          organizerId: donors[d.donor], organizerName: d.donor ? 'NSS Unit, Hindu College' : 'Sharma Family Trust', title: d.title,
          date: new Date(Date.now() + d.days * 86_400_000).toISOString().slice(0, 10), timeWindow: '20:00–23:30', blanketsPlanned: d.blankets,
          zoneNames: d.zones, targetZones: d.zones.map((z) => geohash(SHELTERS.find((s) => s.area === z)!.lat, SHELTERS.find((s) => s.area === z)!.lng).slice(0, 5)),
          status: d.delivered >= d.blankets ? 'DONE' : d.delivered ? 'LIVE' : 'PLANNED', volunteerIds: citizens.slice(0, 4 + d.donor * 3), blanketsHandedOver: d.delivered, createdAt: nowIso(), simulated: true,
        }))!;
        if (!d.delivered) return;
        for (let b = 0; b < 3; b++) {
          const batch = must(await c.models.BlanketBatch.create({
            owner: donors[d.donor], driveId: drive.id, quantity: Math.round(d.blankets / 3), qrCode: `WR-B-${randomBytes(4).toString('hex').toUpperCase()}`,
            deliveredCount: Math.round(d.delivered / 3), holderName: pick(['Saathi Night Patrol', 'Garmi Foundation']), createdAt: nowIso(),
          }))!;
          for (let e = 0; e < 4; e++) {
            const s = SHELTERS.find((x) => x.area === pick(d.zones))!;
            await c.models.BlanketJourneyEvent.create({
              batchId: batch.id, donorId: donors[d.donor], geohash6: geohash(s.lat + rand(-0.004, 0.004), s.lng + rand(-0.004, 0.004)), placeName: s.area,
              count: Math.round(d.delivered / 12), at: new Date(Date.now() + (d.days - rand(0, 1)) * 86_400_000 - rand(0, 5) * 3600_000).toISOString(),
              nightMinTempC: pick(NIGHT_TEMPS), kind: pick(['officer', 'shelter']),
            });
          }
        }
      });
    }
    // Survey
    jobs.push(() => c.models.Survey.create({
      titleEn: 'Night check-in (officer-assisted)', titleHi: 'रात की बातचीत (कार्यकर्ता की मदद से)', active: true,
      questions: [
        { id: 'slept', textEn: 'Where did you sleep last night?', textHi: 'कल रात आप कहाँ सोए थे?', type: 'choice', choices: JSON.stringify([['street', 'Street / footpath', 'सड़क / फ़ुटपाथ'], ['shelter', 'Night shelter', 'रैन बसेरा'], ['station', 'Station / bus stand', 'स्टेशन / बस अड्डा'], ['other', 'Somewhere else', 'कहीं और']]) },
        { id: 'blanket', textEn: 'Did you get a blanket this winter?', textHi: 'क्या इस सर्दी आपको कंबल मिला?', type: 'choice', choices: JSON.stringify([['yes', 'Yes', 'हाँ'], ['no', 'No', 'नहीं']]) },
        { id: 'clean', textEn: 'Is the shelter clean?', textHi: 'क्या रैन बसेरा साफ़ है?', type: 'rating' },
        { id: 'safe', textEn: 'Do you feel safe in the shelter?', textHi: 'क्या आप रैन बसेरे में सुरक्षित महसूस करते हैं?', type: 'rating' },
        { id: 'need', textEn: 'What do you need most?', textHi: 'आपको सबसे ज़्यादा किस चीज़ की ज़रूरत है?', type: 'voice' },
      ],
    }));
    // Posts
    for (const p of POSTS) {
      jobs.push(() => c.models.Post.create({
        authorId: p.author === 0 ? citizens[0] : p.author === 2 ? donors[1] : citizens[p.author], authorName: p.author === 2 ? 'NSS Unit, Hindu College' : CITIZENS[p.author], type: p.type as 'story',
        textOriginal: p.text, language: /[\u0900-\u097F]/.test(p.text) ? 'hi' : 'en', shelterId: 'shelter' in p ? shelterIds[(p as { shelter: string }).shelter] : null,
        moderationStatus: 'APPROVED', likes: Math.floor(rand(3, 40)), cheers: Math.floor(rand(1, 25)), commentCount: 0, reports: 0, createdAt: new Date(Date.now() - rand(1, 96) * 3600_000).toISOString(), simulated: true,
      }));
    }
    history = jobs.length;
    await pool(jobs, 12, (j) => j());
    for (const id of Object.values(shelterIds)) await recomputeShelterQuality(id).catch(() => undefined);
  }

  return {
    ok: true, seconds: Math.round((Date.now() - t0) / 1000), historyWrites: history, shelters: Object.keys(shelterIds).length, officers: officerIds.length,
    demoShelterApiKey: { shelterId: shelterIds.yamuna, shelter: 'Yamuna Pushta Shelter Complex', apiKey: demoKey },
    accounts: { password: DEMO_PASSWORD, admin: `admin@${DEMO_DOMAIN}`, authority: `authority@${DEMO_DOMAIN}`, officer: `officer1@${DEMO_DOMAIN}`, manager: `manager1@${DEMO_DOMAIN}`, donor: `donor1@${DEMO_DOMAIN}`, citizen: `citizen1@${DEMO_DOMAIN}`, lowTierCitizen: `citizen14@${DEMO_DOMAIN}`, honorCitizen: `citizen2@${DEMO_DOMAIN}` },
  };
}

// ───────────────────────────── Demo mode / autopilot
const officerCtx = (sub: string, args: Record<string, unknown>, field: string): Ctx => ({ sub, username: sub, groups: ['CITIZEN', 'OFFICER'], isAdmin: false, args, field });
const managerCtx = (sub: string, args: Record<string, unknown>, field: string): Ctx => ({ sub, username: sub, groups: ['CITIZEN', 'SHELTER_MANAGER'], isAdmin: true, args, field });

async function setDemo(step: string, running = true) {
  const c = await db();
  await systemState();
  await c.models.SystemState.update({ id: 'state', demoRunning: running, demoStep: JSON.stringify({ step, heartbeat: nowIso() }) });
}

async function refreshSimulatedOfficers(spread = false) {
  const c = await db();
  const all = await listAll((nextToken) => c.models.OfficerProfile.list({ filter: { simulated: { eq: true } }, nextToken }));
  for (const o of all) {
    const base = OFFICERS.find((x) => x.name === o.displayName);
    await c.models.OfficerProfile.update({
      id: o.id, onDuty: true, dutyPartition: 'ON', lastSeenAt: nowIso(),
      ...(spread && base && !o.activeJobId ? { lat: base.lat, lng: base.lng, geohash6: geohash(base.lat, base.lng), blanketsInHand: Math.max(o.blanketsInHand ?? 0, base.blankets) } : {}),
    });
  }
  return all.length;
}

async function citizenFor(email: string) {
  const u = await cognito.send(new AdminGetUserCommand({ UserPoolId: poolId(), Username: email }));
  return u.UserAttributes?.find((a) => a.Name === 'sub')?.Value!;
}

async function spawnReports(params: { count?: number; landmarks?: number[]; includeFalse?: boolean }) {
  const reporter = await citizenFor(`citizen1@${DEMO_DOMAIN}`);
  const c = await db();
  const out = [];
  const idx = params.landmarks?.length ? params.landmarks : DEMO_LANDMARKS.map((_, i) => i).slice(0, params.count ?? 3);
  for (const i of idx) {
    const L = DEMO_LANDMARKS[i % DEMO_LANDMARKS.length];
    const who = i === 3 && params.includeFalse ? await citizenFor(`citizen15@${DEMO_DOMAIN}`) : reporter;
    const r = (await createReport({ sub: who, username: who, groups: ['CITIZEN'], isAdmin: false, field: 'submitReport', args: { lat: L.lat, lng: L.lng, landmark: L.landmark, peopleCount: L.people, needs: L.needs, note: L.note } })) as { ok: boolean; reportId?: string };
    if (r.reportId) {
      await c.models.Report.update({ id: r.reportId, demo: true, ...(i === 3 && params.includeFalse ? { gratitude: 'demo_false' } : {}) });
      out.push(r.reportId);
    }
  }
  return out;
}

/**
 * Autopilot for simulated officers: accept after a delay, move every 3 s, arrive, verify with the handover code,
 * ask the person's wishes (blanket, and a shelter bed when they want one), manager confirms arrival, complete, and leave feedback.
 * Real (non-simulated) officers are never driven.
 */
async function tick(acceptDelaySec: number) {
  const c = await db();
  const now = Date.now();
  const open = await listAll((nextToken) => c.models.Report.list({
    filter: { or: ['OFFERED', 'PRECONFIRM', 'ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'HANDED_OVER', 'NEW', 'ESCALATED'].map((s) => ({ status: { eq: s as 'NEW' } })) }, nextToken, limit: 500,
  }));
  const sims = new Map((await listAll((nextToken) => c.models.OfficerProfile.list({ filter: { simulated: { eq: true } }, nextToken }))).map((o) => [o.id, o]));
  let active = 0;
  for (const r of open) {
    active++;
    if (['NEW', 'OFFERED', 'PRECONFIRM', 'ESCALATED'].includes(r.status ?? '')) {
      const { checkReport } = await import('../_lib/dispatch');
      await checkReport(r.id);
      const fresh = must(await c.models.Report.get({ id: r.id }));
      if (!fresh?.currentOfferId) continue;
      const offer = must(await c.models.Offer.get({ id: fresh.currentOfferId }));
      if (!offer || offer.status !== 'PENDING' || !sims.has(offer.owner ?? '')) continue;
      const offeredAt = new Date(offer.createdAt).getTime();
      // Demo: the second report shows a decline → next officer.
      const declineOnce = r.demo && (r.offersMade ?? 0) === 1 && r.landmark?.startsWith('Hazrat Nizamuddin');
      if (now - offeredAt >= acceptDelaySec * 1000) {
        await respondOffer(officerCtx(offer.owner!, { offerId: offer.id, accept: !declineOnce }, 'respondOffer'));
        await setDemo(declineOnce ? 'officer_declined_next_offered' : 'officer_accepted');
      }
      continue;
    }
    const officerId = r.assignedOfficerId ?? '';
    const o = sims.get(officerId);
    if (!o) continue;
    const job = (await listAll((nextToken) => c.models.Offer.offersByReport({ reportId: r.id }, { nextToken }))).find((x) => x.owner === officerId && x.status === 'ACCEPTED');
    if (!job) continue;
    const ctx = (args: Record<string, unknown>, field: string) => officerCtx(officerId, { offerId: job.id, ...args }, field);

    if (r.status === 'ASSIGNED' || r.status === 'EN_ROUTE') {
      const km = haversineKm(o.lat ?? r.lat, o.lng ?? r.lng, r.lat, r.lng);
      if (km < 0.06) {
        await jobAction(ctx({ action: 'ARRIVED' }, 'jobAction'));
        await setDemo('officer_arrived');
      } else {
        const stepKm = Math.max(0.12, km * 0.22);
        const f = Math.min(1, stepKm / km);
        const lat = (o.lat ?? r.lat) + (r.lat - (o.lat ?? r.lat)) * f;
        const lng = (o.lng ?? r.lng) + (r.lng - (o.lng ?? r.lng)) * f;
        await pushLocation(officerCtx(officerId, { lat, lng }, 'pushLocation'));
        await setDemo('officer_moving');
      }
      continue;
    }
    const sinceArrive = now - new Date(job.arrivedAt ?? r.arrivedAt ?? new Date().toISOString()).getTime();
    if (r.status === 'ARRIVED' && sinceArrive > 8000) {
      if (r.gratitude === 'demo_false') {
        await jobAction(ctx({ action: 'FALSE_REPORT', reason: 'No one there; area searched', note: 'Searched 200 m around the flyover with a torch; nobody sleeping there.' }, 'jobAction'));
        await setDemo('false_report_marked');
        continue;
      }
      const secret = must(await c.models.HandoverSecret.get({ id: r.id }));
      await jobAction(ctx({ action: secret ? 'HANDOVER' : 'FOUND', code: secret?.code }, 'jobAction'));
      await setDemo('handover_verified');
      continue;
    }
    if (r.status === 'HANDED_OVER') {
      if (!job.blanketsGiven && (o.blanketsInHand ?? 0) > 0) {
        await jobAction(ctx({ action: 'GIVE_BLANKET', count: Math.min(r.peopleCount, o.blanketsInHand ?? 1) }, 'jobAction'));
        await setDemo('blanket_given');
        continue;
      }
      const wantsShelter = (r.observedNeeds ?? []).some((n) => ['elderly', 'woman', 'child', 'unwell', 'disability'].includes(n ?? ''));
      if (wantsShelter && !job.holdId) {
        const opts = (await shelterOptions(ctx({ beds: r.peopleCount }, 'shelterOptions'))) as { shelters: { id: string }[] };
        const best = opts.shelters[0];
        if (best) {
          await jobAction(ctx({ action: 'HOLD_BED', shelterId: best.id, beds: r.peopleCount }, 'jobAction'));
          await setDemo('bed_held');
          continue;
        }
      }
      if (job.holdId) {
        const hold = must(await c.models.BedHold.get({ id: job.holdId }));
        if (hold?.status === 'ACTIVE') {
          if (now - new Date(hold.createdAt).getTime() > 15000) {
            const s = must(await c.models.Shelter.get({ id: hold.shelterId }));
            await holdAction(managerCtx(s?.managerUserId ?? officerId, { holdId: hold.id, action: 'ARRIVED' }, 'holdAction'));
            await setDemo('arrived_at_shelter');
          }
          continue;
        }
      }
      const wishes = ['blanket', ...(job.holdId ? ['shelter'] : []), ...(Math.random() < 0.3 ? ['food'] : [])];
      await jobAction(ctx({ action: 'COMPLETE', wishes, gratitude: pick(['They smiled and said shukriya.', 'Thank you for not walking past.', 'Garam kambal ke liye dhanyavaad, unhone kaha.']) }, 'jobAction'));
      if (job.holdId) {
        const hold = must(await c.models.BedHold.get({ id: job.holdId }));
        if (hold) {
          await submitFeedback({ sub: officerId, username: officerId, groups: ['OFFICER'], isAdmin: false, field: 'submitFeedback', args: {
            subjectType: 'shelter', subjectId: hold.shelterId, ratings: { cleanliness: 4, sanitation: 4, safety: 5, warmth: 4, staffBehaviour: 5, food: 4 },
            comment: 'Staff welcomed them quickly; clean blankets.', collectedBy: 'officer_assisted', language: 'en' } });
        }
      }
      await setDemo('job_completed');
    }
  }
  return active;
}

async function selfInvoke(payload: unknown) {
  await lambda.send(new InvokeCommand({ FunctionName: process.env.AWS_LAMBDA_FUNCTION_NAME, InvocationType: 'Event', Payload: Buffer.from(JSON.stringify(payload)) }));
}

async function demoLoop(p: { until: number; acceptDelaySec: number }) {
  const started = Date.now();
  let lastRefresh = 0;
  while (Date.now() < p.until && Date.now() - started < 13 * 60_000) {
    const state = await systemState();
    if (!state.demoRunning) return { ok: true, stopped: true };
    if (Date.now() - lastRefresh > 60_000) { await refreshSimulatedOfficers(); lastRefresh = Date.now(); }
    try { await tick(p.acceptDelaySec); } catch (e) { console.error('tick', e); }
    await sleep(3000);
  }
  if (Date.now() < p.until) { await selfInvoke({ action: 'demoLoop', ...p }); return { ok: true, continued: true }; }
  await setDemo('finished', false);
  return { ok: true, finished: true };
}

type Event = { action?: string; params?: unknown; until?: number; acceptDelaySec?: number; info?: { fieldName?: string }; arguments?: { action?: string; params?: unknown } };

export const handler = async (event: Event) => {
  const action = event.arguments?.action ?? event.action ?? 'seed';
  const raw = event.arguments?.params ?? event.params ?? {};
  const params = (typeof raw === 'string' ? JSON.parse(raw || '{}') : raw) as Record<string, unknown>;
  try {
    switch (action) {
      case 'seed':
        return await seedAll();
      case 'seedAsync':
        await selfInvoke({ action: 'seed' });
        return { ok: true, started: true };
      case 'demoStart': {
        const c = await db();
        const minutes = Math.min(60, Number(params.minutes ?? 20));
        const acceptDelaySec = Math.min(60, Math.max(2, Number(params.acceptDelaySec ?? 8)));
        await c.models.SystemState.update({ id: 'state', coldNightMode: true, nightMinTempC: Number(params.tempC ?? 4) });
        await refreshSimulatedOfficers(true);
        await setDemo('started');
        const reports = params.spawn === false ? [] : await spawnReports({ count: Number(params.count ?? 4), includeFalse: params.includeFalse !== false });
        await selfInvoke({ action: 'demoLoop', until: Date.now() + minutes * 60_000, acceptDelaySec });
        return { ok: true, reports, minutes, acceptDelaySec };
      }
      case 'spawnReport':
        return { ok: true, reports: await spawnReports({ landmarks: [Number(params.landmark ?? 0)], includeFalse: Number(params.landmark) === 3 }) };
      case 'demoLoop':
        return await demoLoop({ until: Number(event.until ?? params.until ?? Date.now() + 10 * 60_000), acceptDelaySec: Number(event.acceptDelaySec ?? params.acceptDelaySec ?? 8) });
      case 'ensureAutopilot': {
        // Called by api/sweeps in DEMO_MODE so judges' own reports are handled by simulated officers.
        const state = await systemState();
        let hb = 0;
        try { hb = new Date(JSON.parse(state.demoStep ?? '{}').heartbeat ?? 0).getTime(); } catch { hb = 0; }
        if (state.demoRunning && Date.now() - hb < 30_000) return { ok: true, alreadyRunning: true };
        await setDemo('autopilot');
        await selfInvoke({ action: 'demoLoop', until: Date.now() + 12 * 60_000, acceptDelaySec: 10 });
        return { ok: true, started: true };
      }
      case 'demoStop':
        await setDemo('stopped', false);
        return { ok: true };
      case 'coldNight': {
        const c = await db();
        await systemState();
        await c.models.SystemState.update({ id: 'state', coldNightMode: params.on !== false, nightMinTempC: Number(params.tempC ?? 4) });
        return { ok: true };
      }
      case 'refreshOfficers':
        return { ok: true, refreshed: await refreshSimulatedOfficers(true) };
      default:
        return { ok: false, error: 'unknown_action' };
    }
  } catch (e) {
    console.error('seed/demo', action, e);
    return { ok: false, error: (e as Error).message };
  }
};

export { ttlIn };
