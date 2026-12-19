import { db, listAll, must, nowIso } from '../_lib/data';
import { checkReport } from '../_lib/dispatch';
import { notify } from '../_lib/core';
import { releaseHold } from '../api/officer';
import { kickAutopilot } from '../_lib/demo';

/**
 * EventBridge every minute: offer timeouts (backstop for the 10 s client checks), escalation re-dispatch every
 * 2 min for 60 min, bed-hold expiry (45 min), and taking stale officers off duty (no location for 30 min).
 */
export const handler = async () => {
  const c = await db();
  const now = Date.now();
  const stats = { reports: 0, holdsExpired: 0, officersOff: 0 };

  const open = await listAll((nextToken) =>
    c.models.Report.list({ filter: { or: [{ status: { eq: 'NEW' } }, { status: { eq: 'OFFERED' } }, { status: { eq: 'PRECONFIRM' } }, { status: { eq: 'ESCALATED' } }] }, nextToken, limit: 500 }),
  );
  for (const r of open) {
    try { await checkReport(r.id); stats.reports++; } catch (e) { console.error('checkReport', r.id, e); }
  }

  const holds = await listAll((nextToken) => c.models.BedHold.list({ filter: { status: { eq: 'ACTIVE' } }, nextToken, limit: 500 }));
  for (const h of holds) {
    if (new Date(h.expiresAt).getTime() < now) {
      await releaseHold(h, 'EXPIRED');
      stats.holdsExpired++;
      const offers = await listAll((nextToken) => c.models.Offer.offersByReport({ reportId: h.reportId }, { nextToken }));
      const job = offers.find((o) => o.holdId === h.id);
      if (job?.owner) {
        await notify(job.owner, {
          kind: 'hold_expired', link: '/officer', titleEn: 'Bed hold expired', titleHi: 'बिस्तर की रोक ख़त्म',
          bodyEn: 'The 45-minute bed hold ran out. Choose a shelter again if they still want a bed.', bodyHi: '45 मिनट की रोक ख़त्म हो गई। अगर उन्हें अब भी बिस्तर चाहिए तो फिर से रैन बसेरा चुनें।',
        });
      }
    }
  }

  const officers = await listAll((nextToken) => c.models.OfficerProfile.officersByDuty({ dutyPartition: 'ON' }, { nextToken }));
  for (const o of officers) {
    if (!o.simulated && !o.activeJobId && o.lastSeenAt && now - new Date(o.lastSeenAt).getTime() > 30 * 60_000) {
      must(await c.models.OfficerProfile.update({ id: o.id, onDuty: false, dutyPartition: 'OFF' }));
      stats.officersOff++;
    }
  }
  // DEMO_MODE: keep simulated officers alive and the autopilot running while reports are open.
  if (process.env.DEMO_MODE === 'true') {
    const sims = await listAll((nextToken) => c.models.OfficerProfile.list({ filter: { simulated: { eq: true } }, nextToken }));
    for (const o of sims) await c.models.OfficerProfile.update({ id: o.id, onDuty: true, dutyPartition: 'ON', lastSeenAt: nowIso() });
    if (open.length) await kickAutopilot();
  }
  console.log('sweep', nowIso(), stats);
  return stats;
};
