import { db, must, nowIso, ttlIn, type M } from './data';
import { etaMatrix } from './aws';
import { adminAlert, notify, onDutyOfficers, offersForReport, isOpen } from './core';
import {
  DISPATCH, eligibleCandidates, fallbackEtaMinutes, rankCandidates, travelMode, type OfficerCandidate, type Vehicle,
} from '../../../shared/dispatch-rank';
import { haversineKm } from '../../../shared/geo';

type Report = M<'Report'>;
type Officer = M<'OfficerProfile'>;
interface HistoryEntry { officerId: string; offeredAt: string; response: string; respondedAt?: string; etaMinutes?: number; kind?: string }

export const history = (r: Report): HistoryEntry[] => {
  const h = r.offerHistory;
  if (!h) return [];
  try { return (typeof h === 'string' ? JSON.parse(h) : h) as HistoryEntry[]; } catch { return []; }
};

const toCandidate = (o: Officer): OfficerCandidate => ({
  id: o.id, lat: o.lat ?? 0, lng: o.lng ?? 0, vehicleType: (o.vehicleType ?? 'walk') as Vehicle, blanketsInHand: o.blanketsInHand ?? 0,
  rating: o.rating ?? 4, lastSeenAt: o.lastSeenAt ?? '1970-01-01T00:00:00Z', activeJobId: o.activeJobId, verificationStatus: o.verificationStatus ?? 'PENDING',
  dutyPartition: o.dutyPartition,
});

/** Step 2: route-matrix ETAs (Amazon Location), grouped by travel mode; haversine fallback per officer. */
async function withEtas<T extends OfficerCandidate & { distanceKm: number }>(cands: T[], dest: { lat: number; lng: number }) {
  const out = cands.map((c) => ({ ...c, etaMinutes: fallbackEtaMinutes(c.distanceKm, c.vehicleType), etaSource: 'fallback' as 'route' | 'fallback' }));
  for (const mode of ['Pedestrian', 'Car'] as const) {
    const idx = out.map((c, i) => (travelMode(c.vehicleType) === mode ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) continue;
    try {
      const etas = await etaMatrix(idx.map((i) => out[i]), dest, mode);
      etas.forEach((m, k) => { if (m !== null) { out[idx[k]].etaMinutes = m; out[idx[k]].etaSource = 'route'; } });
    } catch (e) {
      console.warn('route matrix failed; haversine fallback', (e as Error).message);
    }
  }
  return out;
}

function offerTexts(r: Report) {
  const needs = (r.observedNeeds ?? []).filter(Boolean).join(', ');
  return { needs, landmark: r.landmark ?? `${r.lat.toFixed(4)}, ${r.lng.toFixed(4)}` };
}

/**
 * Dispatch engine (Section 7.3). Deterministic: offers the report to the best-ranked eligible officer,
 * or escalates. Safe to call repeatedly (checkOffer / sweeps).
 */
export async function dispatchReport(reportId: string, opts: { escalationRetry?: boolean } = {}): Promise<{ status: string; offerId?: string }> {
  const c = await db();
  const report = must(await c.models.Report.get({ id: reportId }));
  if (!report || !['NEW', 'OFFERED', 'ESCALATED', 'PRECONFIRM'].includes(report.status ?? '')) return { status: report?.status ?? 'MISSING' };

  const hist = history(report);
  const offersMade = report.offersMade ?? 0;
  const now = new Date();

  // In an escalation retry round, officers who declined earlier may be free again: only exclude pending offers.
  const exclude = new Set(opts.escalationRetry ? hist.filter((h) => h.response === 'PENDING').map((h) => h.officerId) : hist.map((h) => h.officerId));

  if (!opts.escalationRetry && offersMade >= DISPATCH.maxOffers) return escalate(report, hist);

  const officers = (await onDutyOfficers()).map(toCandidate);
  const eligible = eligibleCandidates(officers, report.lat, report.lng, now, exclude);
  if (!eligible.length) {
    if (opts.escalationRetry) {
      must(await c.models.Report.update({ id: report.id, lastDispatchAt: nowIso() }));
      return { status: 'ESCALATED' };
    }
    return escalate(report, hist);
  }

  const ranked = rankCandidates(await withEtas(eligible, report), report.peopleCount);
  const top = ranked[0];
  const isLow = report.reporterTier === 'low' && !hist.some((h) => h.response === 'ACCEPTED');
  const expiresAt = new Date(now.getTime() + DISPATCH.offerSeconds * 1000).toISOString();
  const { landmark } = offerTexts(report);

  const offer = must(
    await c.models.Offer.create({
      owner: top.id, reportId: report.id, kind: isLow ? 'PRECONFIRM' : 'DIRECT', landmark, lat: report.lat, lng: report.lng,
      peopleCount: report.peopleCount, needs: report.observedNeeds, note: report.note, etaMinutes: top.etaMinutes,
      distanceKm: Math.round(top.distanceKm * 100) / 100, priorityScore: report.priorityScore, expiresAt, status: 'PENDING',
      ttl: ttlIn(30 * 86400),
    }),
  )!;
  hist.push({ officerId: top.id, offeredAt: now.toISOString(), response: 'PENDING', etaMinutes: top.etaMinutes, kind: offer.kind ?? 'DIRECT' });
  must(
    await c.models.Report.update({
      id: report.id, status: isLow ? 'PRECONFIRM' : 'OFFERED', currentOfferId: offer.id, offerExpiresAt: expiresAt,
      offerHistory: JSON.stringify(hist), offersMade: offersMade + 1, lastDispatchAt: nowIso(),
      ...(opts.escalationRetry ? {} : { escalatedAt: report.escalatedAt }),
    }),
  );
  await notify(top.id, {
    kind: 'offer', link: '/officer',
    titleEn: 'New request nearby', titleHi: 'पास में नई मदद की ज़रूरत',
    bodyEn: `${report.peopleCount} ${report.peopleCount === 1 ? 'person' : 'people'} near ${landmark} · about ${Math.round(top.etaMinutes)} min away`,
    bodyHi: `${landmark} के पास ${report.peopleCount} लोग · लगभग ${Math.round(top.etaMinutes)} मिनट दूर`,
  });
  return { status: 'OFFERED', offerId: offer.id };
}

/** Step 5: no officer free → ESCALATED, open job to all on-duty officers within 15 km, admin alert, honest reporter message. */
async function escalate(report: Report, hist: HistoryEntry[]): Promise<{ status: string }> {
  const c = await db();
  const now = new Date();
  const first = !report.escalatedAt;
  must(
    await c.models.Report.update({
      id: report.id, status: 'ESCALATED', escalatedAt: report.escalatedAt ?? now.toISOString(), currentOfferId: null, offerExpiresAt: null,
      lastDispatchAt: now.toISOString(), offerHistory: JSON.stringify(hist),
    }),
  );
  if (!first) return { status: 'ESCALATED' };

  const { landmark } = offerTexts(report);
  const officers = (await onDutyOfficers()).filter(
    (o) => o.verificationStatus === 'APPROVED' && !o.activeJobId && o.lat != null && o.lng != null &&
      haversineKm(report.lat, report.lng, o.lat!, o.lng!) <= DISPATCH.openJobRadiusKm,
  );
  const expiresAt = new Date(now.getTime() + DISPATCH.escalationWindowMinutes * 60_000).toISOString();
  for (const o of officers) {
    const km = haversineKm(report.lat, report.lng, o.lat!, o.lng!);
    await c.models.Offer.create({
      owner: o.id, reportId: report.id, kind: 'OPEN', landmark, lat: report.lat, lng: report.lng, peopleCount: report.peopleCount,
      needs: report.observedNeeds, note: report.note, distanceKm: Math.round(km * 100) / 100,
      etaMinutes: fallbackEtaMinutes(km, (o.vehicleType ?? 'walk') as Vehicle), priorityScore: report.priorityScore, expiresAt, status: 'PENDING',
      ttl: ttlIn(30 * 86400),
    });
    await notify(o.id, {
      kind: 'open_job', link: '/officer', titleEn: 'Open job — no one has taken it', titleHi: 'खुला काम — अभी किसी ने नहीं लिया',
      bodyEn: `${report.peopleCount} near ${landmark}, ${km.toFixed(1)} km away. Can you go?`, bodyHi: `${landmark} के पास ${report.peopleCount} लोग, ${km.toFixed(1)} किमी दूर। क्या आप जा सकते हैं?`,
    });
  }
  await adminAlert({
    kind: 'escalation', refId: report.id, link: '/admin',
    titleEn: 'Report escalated — no officer accepted', titleHi: 'रिपोर्ट आगे बढ़ाई गई — किसी कार्यकर्ता ने नहीं लिया',
    bodyEn: `${report.peopleCount} near ${landmark}. ${officers.length} on-duty officers within 15 km alerted.`,
    bodyHi: `${landmark} के पास ${report.peopleCount} लोग। 15 किमी के अंदर ड्यूटी पर ${officers.length} कार्यकर्ताओं को सूचना भेजी गई।`,
  });
  if (report.owner) {
    await notify(report.owner, {
      kind: 'escalated', link: `/report/${report.id}`, titleEn: 'No officer free right now', titleHi: 'अभी कोई कार्यकर्ता खाली नहीं है',
      bodyEn: "We've alerted every NGO nearby. You can stay if it's safe, or leave — we'll keep trying.",
      bodyHi: 'हमने पास के सभी NGO को सूचना दी है। सुरक्षित हो तो रुकें, या जा सकते हैं — हम कोशिश करते रहेंगे।',
    });
  }
  return { status: 'ESCALATED' };
}

/** Mark the current offer as timed out / declined and move on to the next officer. */
export async function closeOfferAndRedispatch(report: Report, offerId: string, response: 'DECLINED' | 'TIMEOUT') {
  const c = await db();
  const offer = must(await c.models.Offer.get({ id: offerId }));
  if (offer && offer.status === 'PENDING') {
    must(await c.models.Offer.update({ id: offerId, status: response === 'TIMEOUT' ? 'EXPIRED' : 'DECLINED' }));
  }
  const hist = history(report);
  const h = [...hist].reverse().find((x) => x.officerId === offer?.owner && x.response === 'PENDING');
  if (h) { h.response = response; h.respondedAt = nowIso(); }
  must(await c.models.Report.update({ id: report.id, offerHistory: JSON.stringify(hist), currentOfferId: null }));
  return dispatchReport(report.id);
}

/** Called by the reporter/officer screens every 10 s and by the sweeps function every minute. */
export async function checkReport(reportId: string): Promise<string> {
  const c = await db();
  const report = must(await c.models.Report.get({ id: reportId }));
  if (!report || !isOpen(report.status)) return report?.status ?? 'MISSING';
  const now = Date.now();
  if ((report.status === 'OFFERED' || report.status === 'PRECONFIRM') && report.currentOfferId && report.offerExpiresAt && new Date(report.offerExpiresAt).getTime() < now) {
    return (await closeOfferAndRedispatch(report, report.currentOfferId, 'TIMEOUT')).status;
  }
  // submitReport dispatches synchronously; only rescue NEW reports that have been stuck for 20 s (avoids duplicate offers).
  if (report.status === 'NEW') return now - new Date(report.createdAt).getTime() > 20_000 ? (await dispatchReport(report.id)).status : 'NEW';
  if (report.status === 'ESCALATED' && report.escalatedAt) {
    const sinceEsc = now - new Date(report.escalatedAt).getTime();
    const sinceLast = now - new Date(report.lastDispatchAt ?? report.escalatedAt).getTime();
    if (sinceEsc <= DISPATCH.escalationWindowMinutes * 60_000 && sinceLast >= DISPATCH.escalationRetryMinutes * 60_000) {
      return (await dispatchReport(report.id, { escalationRetry: true })).status;
    }
  }
  return report.status ?? 'UNKNOWN';
}

/** Accept an offer (direct, pre-confirm "go", or first-come open job). */
export async function acceptOffer(offer: M<'Offer'>, officer: Officer) {
  const c = await db();
  const report = must(await c.models.Report.get({ id: offer.reportId }));
  if (!report || !isOpen(report.status) || ['ASSIGNED', 'EN_ROUTE', 'ARRIVED'].includes(report.status ?? '')) {
    must(await c.models.Offer.update({ id: offer.id, status: 'TAKEN' }));
    return { ok: false, reason: 'already_taken' };
  }
  if (offer.kind !== 'OPEN' && report.currentOfferId !== offer.id) {
    must(await c.models.Offer.update({ id: offer.id, status: 'EXPIRED' }));
    return { ok: false, reason: 'expired' };
  }
  const now = nowIso();
  const hist = history(report);
  const h = [...hist].reverse().find((x) => x.officerId === officer.id && x.response === 'PENDING');
  if (h) { h.response = 'ACCEPTED'; h.respondedAt = now; } else hist.push({ officerId: officer.id, offeredAt: now, response: 'ACCEPTED', respondedAt: now, kind: offer.kind ?? 'OPEN' });

  must(await c.models.Offer.update({ id: offer.id, status: 'ACCEPTED', jobStatus: 'ASSIGNED' }));
  must(await c.models.OfficerProfile.update({ id: officer.id, activeJobId: report.id }));
  must(
    await c.models.Report.update({
      id: report.id, status: 'ASSIGNED', assignedOfficerId: officer.id, officerName: (officer.displayName ?? 'Officer').split(' ')[0],
      officerNgo: officer.ngoName, officerVehicle: officer.vehicleType, officerRating: officer.rating, officerLat: officer.lat, officerLng: officer.lng,
      etaMinutes: offer.etaMinutes, assignedAt: now, currentOfferId: offer.id, offerExpiresAt: null, offerHistory: JSON.stringify(hist),
    }),
  );
  // Close any other pending offers for this report (open-job broadcast, earlier offers).
  for (const o of await offersForReport(report.id)) {
    if (o.id !== offer.id && o.status === 'PENDING') await c.models.Offer.update({ id: o.id, status: 'TAKEN' });
  }
  if (report.owner) {
    await notify(report.owner, {
      kind: 'assigned', link: `/report/${report.id}`, titleEn: `${(officer.displayName ?? 'An officer').split(' ')[0]} is on the way`,
      titleHi: `${(officer.displayName ?? 'कार्यकर्ता').split(' ')[0]} रास्ते में हैं`,
      bodyEn: `${officer.ngoName ?? ''} · about ${Math.round(offer.etaMinutes ?? 0)} min. Share your 4-digit code when they arrive.`,
      bodyHi: `${officer.ngoName ?? ''} · लगभग ${Math.round(offer.etaMinutes ?? 0)} मिनट। पहुँचने पर उन्हें अपना 4 अंकों का कोड बताएँ।`,
    });
  }
  return { ok: true, reportId: report.id };
}
