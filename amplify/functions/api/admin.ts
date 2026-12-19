import { CognitoIdentityProviderClient, AdminAddUserToGroupCommand, AdminGetUserCommand, ListUsersCommand } from '@aws-sdk/client-cognito-identity-provider';
import { db, must, listAll, nowIso } from '../_lib/data';
import { presign, sendEmail, escapeHtml } from '../_lib/aws';
import { adminAlert, applyTrust, notify } from '../_lib/core';
import { runVerification } from '../_lib/verify';
import { geohash, DELHI_CENTER } from '../../../shared/geo';
import { type Ctx, UserError, requireUser, str, parseJson } from './ctx';

const cognito = new CognitoIdentityProviderClient({ region: 'us-east-1' });
const poolId = () => process.env.AMPLIFY_AUTH_USERPOOL_ID ?? '';

/** Cognito username for a sub (federated Google users have usernames like google_123…, not their sub). */
export async function usernameForSub(sub: string): Promise<string> {
  const r = await cognito.send(new ListUsersCommand({ UserPoolId: poolId(), Filter: `sub = "${sub.replace(/"/g, '')}"`, Limit: 1 }));
  return r.Users?.[0]?.Username ?? sub;
}

export async function submitApplication(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const kind = String(ctx.args.kind) === 'SHELTER_MANAGER' ? 'SHELTER_MANAGER' : 'OFFICER';
  const existing = await listAll((nextToken) => c.models.Application.list({ filter: { owner: { eq: sub }, status: { eq: 'PENDING' } }, nextToken, limit: 20 }));
  if (existing.length) return { ok: false, error: 'already_pending', applicationId: existing[0].id };
  const keys = ['idCardKey', 'letterKey', 'selfieKey'].map((k) => str(ctx.args[k], 300));
  if (keys.some((k) => k && !k.startsWith('verification/'))) throw new UserError('bad_key');
  let shelterName: string | null = null;
  const shelterId = str(ctx.args.shelterId, 80) || null;
  if (shelterId) shelterName = must(await c.models.Shelter.get({ id: shelterId }))?.nameEn ?? null;
  const profile = must(await c.models.UserProfile.get({ id: sub }));
  const app = must(
    await c.models.Application.create({
      owner: sub, kind, displayName: str(ctx.args.displayName, 80) || profile?.displayName, ngoName: str(ctx.args.ngoName, 120),
      darpanId: str(ctx.args.darpanId, 30).toUpperCase(), designation: str(ctx.args.designation, 80), shelterId, shelterName,
      idCardKey: keys[0] || null, letterKey: keys[1] || null, selfieKey: keys[2] || null, status: 'PENDING',
    }),
  )!;
  if (profile) await c.models.UserProfile.update({ id: sub, requestedRole: kind });
  const v = await runVerification(app.id).catch((e: Error) => ({ error: e.message }));
  await adminAlert({
    kind: 'application', refId: app.id, link: '/admin', titleEn: `New ${kind === 'OFFICER' ? 'officer' : 'shelter manager'} application`,
    titleHi: kind === 'OFFICER' ? 'NGO कार्यकर्ता का नया आवेदन' : 'रैन बसेरा प्रबंधक का नया आवेदन', bodyEn: `${app.displayName ?? ''} · ${app.ngoName ?? shelterName ?? ''}`,
    bodyHi: `${app.displayName ?? ''} · ${app.ngoName ?? shelterName ?? ''}`,
  });
  return { ok: true, applicationId: app.id, verification: v };
}

export async function decideApplication(ctx: Ctx) {
  const admin = requireUser(ctx);
  const c = await db();
  const app = must(await c.models.Application.get({ id: String(ctx.args.applicationId) }));
  if (!app || !app.owner) throw new UserError('not_found');
  if (app.status !== 'PENDING') return { ok: false, error: 'already_decided' };
  const approve = ctx.args.approve === true;
  const note = str(ctx.args.note, 300);
  const checklist = ctx.args.checklist ? JSON.stringify(parseJson(ctx.args.checklist, [])) : app.checklist;

  if (approve) {
    const group = app.kind === 'SHELTER_MANAGER' ? 'SHELTER_MANAGER' : 'OFFICER';
    await cognito.send(new AdminAddUserToGroupCommand({ UserPoolId: poolId(), Username: await usernameForSub(app.owner), GroupName: group }));
    if (group === 'OFFICER') {
      const existing = must(await c.models.OfficerProfile.get({ id: app.owner }));
      const base = {
        displayName: app.displayName, ngoName: app.ngoName, darpanId: app.darpanId, designation: app.designation, verificationStatus: 'APPROVED' as const,
        rating: existing?.rating ?? 4.5, jobsCompleted: existing?.jobsCompleted ?? 0,
      };
      if (existing) must(await c.models.OfficerProfile.update({ id: app.owner, ...base }));
      else must(await c.models.OfficerProfile.create({
        id: app.owner, owner: app.owner, ...base, onDuty: false, dutyPartition: 'OFF', geohash6: geohash(DELHI_CENTER.lat, DELHI_CENTER.lng),
        blanketsInHand: 0, vehicleType: 'walk', coldJobs: 0, nightStreak: 0,
      }));
    } else if (app.shelterId) {
      must(await c.models.Shelter.update({ id: app.shelterId, managerUserId: app.owner }));
    }
  }
  must(await c.models.Application.update({ id: app.id, status: approve ? 'APPROVED' : 'REJECTED', adminNote: note || null, decidedBy: admin, checklist }));

  const roleEn = app.kind === 'SHELTER_MANAGER' ? 'shelter manager' : 'NGO officer';
  const roleHi = app.kind === 'SHELTER_MANAGER' ? 'रैन बसेरा प्रबंधक' : 'NGO कार्यकर्ता';
  await notify(app.owner, {
    kind: 'application', link: '/home',
    titleEn: approve ? `You're verified as ${roleEn}` : `Your ${roleEn} application was not approved`,
    titleHi: approve ? `आप ${roleHi} के रूप में सत्यापित हैं` : `आपका ${roleHi} आवेदन मंज़ूर नहीं हुआ`,
    bodyEn: approve ? 'Sign out and back in once to switch on your new tools.' : note || 'Please check your documents and apply again.',
    bodyHi: approve ? 'नए टूल चालू करने के लिए एक बार साइन आउट करके फिर साइन इन करें।' : note || 'कृपया अपने दस्तावेज़ जाँचें और फिर से आवेदन करें।',
  });
  let emailed = false;
  try {
    const u = await cognito.send(new AdminGetUserCommand({ UserPoolId: poolId(), Username: await usernameForSub(app.owner) }));
    const email = u.UserAttributes?.find((a) => a.Name === 'email')?.Value;
    if (email) {
      const r = await sendEmail([email], approve ? `WarmRoute: you're verified as ${roleEn}` : 'WarmRoute: application update',
        `<p>Namaste ${escapeHtml(app.displayName ?? '')},</p><p>${approve ? `Your ${roleEn} application has been approved. Sign in again to start.` : `Your ${roleEn} application was not approved. ${escapeHtml(note)}`}</p><p>— WarmRoute</p>`);
      emailed = r.ok;
    }
  } catch (e) {
    console.warn('decision email skipped', (e as Error).message);
  }
  return { ok: true, emailed };
}

export async function applicationDocs(ctx: Ctx) {
  const c = await db();
  const app = must(await c.models.Application.get({ id: String(ctx.args.applicationId) }));
  if (!app) throw new UserError('not_found');
  const sign = async (k?: string | null) => (k ? presign(k, 300) : null);
  return { idCard: await sign(app.idCardKey), letter: await sign(app.letterKey), selfie: await sign(app.selfieKey), expiresInSeconds: 300 };
}

export async function decideAppeal(ctx: Ctx) {
  const c = await db();
  const appeal = must(await c.models.Appeal.get({ id: String(ctx.args.appealId) }));
  if (!appeal || appeal.status !== 'OPEN' || !appeal.owner) throw new UserError('not_found');
  const uphold = ctx.args.uphold === true;
  must(await c.models.Appeal.update({ id: appeal.id, status: uphold ? 'UPHELD' : 'REJECTED' }));
  if (uphold) {
    await applyTrust(appeal.owner, 'APPEAL_UPHELD', appeal.markedAt ?? undefined);
    const r = must(await c.models.Report.get({ id: appeal.reportId }));
    if (r) must(await c.models.Report.update({ id: r.id, status: 'NOT_FOUND', falseReason: null }));
  }
  await notify(appeal.owner, {
    kind: 'appeal', link: '/trust', titleEn: uphold ? 'Your appeal was accepted' : 'Your appeal was reviewed', titleHi: uphold ? 'आपकी अपील मंज़ूर हुई' : 'आपकी अपील की समीक्षा हुई',
    bodyEn: uphold ? 'The false-report mark has been removed and your trust score restored.' : 'After review, the original decision stays. Thank you for explaining.',
    bodyHi: uphold ? 'ग़लत रिपोर्ट का निशान हटा दिया गया और आपके भरोसा अंक लौटा दिए गए।' : 'समीक्षा के बाद पहला फ़ैसला बना रहेगा। बताने के लिए धन्यवाद।',
  });
  return { ok: true };
}

export async function adminOverview() {
  const c = await db();
  const [apps, appeals, posts, alerts, sos, officers] = await Promise.all([
    listAll((nextToken) => c.models.Application.list({ filter: { status: { eq: 'PENDING' } }, nextToken, limit: 200 })),
    listAll((nextToken) => c.models.Appeal.list({ filter: { status: { eq: 'OPEN' } }, nextToken, limit: 200 })),
    listAll((nextToken) => c.models.Post.list({ filter: { moderationStatus: { eq: 'PENDING' } }, nextToken, limit: 200 })),
    listAll((nextToken) => c.models.AdminAlert.list({ filter: { resolved: { ne: true } }, nextToken, limit: 300 })),
    listAll((nextToken) => c.models.SosEvent.list({ filter: { status: { ne: 'CLOSED' } }, nextToken, limit: 200 })),
    listAll((nextToken) => c.models.OfficerProfile.list({ nextToken, limit: 500 })),
  ]);
  const appealDetails = [];
  for (const a of appeals) {
    const r = must(await c.models.Report.get({ id: a.reportId }));
    appealDetails.push({ ...a, landmark: r?.landmark, arrivedAt: r?.arrivedAt, resolvedAt: r?.resolvedAt });
  }
  return {
    applications: apps.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    appeals: appealDetails,
    pendingPosts: posts,
    alerts: alerts.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')).slice(0, 50),
    sos,
    officers: officers.map((o) => ({ id: o.id, displayName: o.displayName, ngoName: o.ngoName, dutyPartition: o.dutyPartition, activeJobId: o.activeJobId, simulated: o.simulated, lat: o.lat, lng: o.lng, lastSeenAt: o.lastSeenAt })),
    generatedAt: nowIso(),
  };
}
