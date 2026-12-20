import { db, must, nowIso } from '../_lib/data';
import { deleteObject } from '../_lib/aws';
import { adminAlert, trustOf } from '../_lib/core';
import { classifyWithAi, moderateImage } from './moderation';
import { recomputeShelterQuality } from './shelter';
import { type Ctx, UserError, requireUser, str } from './ctx';

const TYPES = ['story', 'drive', 'review', 'thanks'] as const;

export async function createPost(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const text = str(ctx.args.text, 1000);
  if (text.length < 3) return { ok: false, error: 'too_short' };
  const type = (TYPES as readonly string[]).includes(String(ctx.args.type)) ? (String(ctx.args.type) as (typeof TYPES)[number]) : 'story';
  const imageKey = str(ctx.args.imageKey, 300) || null;
  if (imageKey && !imageKey.startsWith('posts/')) throw new UserError('bad_image_key');
  const profile = must(await c.models.UserProfile.get({ id: sub }));
  const trust = await trustOf(sub);

  let status: 'APPROVED' | 'BLOCKED_FACE' | 'BLOCKED_TOXIC' | 'BLOCKED_UNSAFE' | 'PENDING' = 'APPROVED';
  let reason = '';
  const cls = await classifyWithAi(text);
  if (cls.toxic) { status = 'BLOCKED_TOXIC'; reason = cls.reasons.join(', '); }
  else if (cls.uncertain) { status = 'PENDING'; reason = cls.reasons.join(', ') || 'uncertain'; }

  if (imageKey && status !== 'BLOCKED_TOXIC') {
    try {
      const img = await moderateImage(imageKey);
      if (img.status !== 'APPROVED') {
        status = img.status;
        reason = img.detail ?? '';
        await deleteObject(imageKey); // never keep a blocked image
      }
    } catch (e) {
      console.warn('image moderation failed; holding for review', (e as Error).message);
      status = 'PENDING';
      reason = 'image_check_unavailable';
    }
  }

  const post = must(
    await c.models.Post.create({
      authorId: sub, authorName: profile?.displayName ?? 'Friend', authorTier: trust.priorityTier, type, textOriginal: text,
      language: str(ctx.args.language, 5) || (/[\u0900-\u097F]/.test(text) ? 'hi' : 'en'),
      imageKey: status.startsWith('BLOCKED') ? null : imageKey, shelterId: str(ctx.args.shelterId, 80) || null, moderationStatus: status,
      moderationReason: reason || null, likes: 0, cheers: 0, commentCount: 0, reports: 0, createdAt: nowIso(),
    }),
  )!;
  if (status === 'PENDING') {
    await adminAlert({
      kind: 'moderation', refId: post.id, link: '/admin', titleEn: 'Post waiting for review', titleHi: 'पोस्ट समीक्षा के इंतज़ार में',
      bodyEn: text.slice(0, 140), bodyHi: text.slice(0, 140),
    });
  }
  if (type === 'review' && post.shelterId && status === 'APPROVED') await recomputeShelterQuality(post.shelterId).catch(() => undefined);
  return { ok: true, postId: post.id, moderationStatus: status };
}

export async function reactPost(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  // Saath reactions: like = Shukriya, cheer = Garmi, warmth = Send warmth (press and hold), kambal = Kambal.
  const FIELDS = { like: 'likes', cheer: 'cheers', warmth: 'warmth', kambal: 'kambals' } as const;
  const kind = (Object.keys(FIELDS).includes(String(ctx.args.kind)) ? String(ctx.args.kind) : 'like') as keyof typeof FIELDS;
  const post = must(await c.models.Post.get({ id: String(ctx.args.postId) }));
  if (!post) throw new UserError('not_found');
  const id = `${post.id}#${sub}#${kind}`;
  const existing = must(await c.models.Reaction.get({ id }));
  const field = FIELDS[kind];
  const current = (post[field] ?? 0) as number;
  if (existing && kind === 'warmth') return { ok: true, active: true, count: current }; // warmth is sent once, never taken back
  if (existing) {
    must(await c.models.Reaction.delete({ id }));
    must(await c.models.Post.update({ id: post.id, [field]: Math.max(0, current - 1) }));
    return { ok: true, active: false, count: Math.max(0, current - 1) };
  }
  must(await c.models.Reaction.create({ id, postId: post.id, userId: sub, kind }));
  must(await c.models.Post.update({ id: post.id, [field]: current + 1 }));
  return { ok: true, active: true, count: current + 1 };
}

export async function addComment(ctx: Ctx) {
  const sub = requireUser(ctx);
  const c = await db();
  const text = str(ctx.args.text, 400);
  if (!text) return { ok: false, error: 'empty' };
  const post = must(await c.models.Post.get({ id: String(ctx.args.postId) }));
  if (!post) throw new UserError('not_found');
  const cls = await classifyWithAi(text);
  if (cls.toxic) return { ok: false, error: 'blocked_toxic' };
  const profile = must(await c.models.UserProfile.get({ id: sub }));
  const status = cls.uncertain ? 'PENDING' : 'APPROVED';
  must(await c.models.Comment.create({ postId: post.id, authorId: sub, authorName: profile?.displayName ?? 'Friend', text, moderationStatus: status, createdAt: nowIso() }));
  if (status === 'APPROVED') must(await c.models.Post.update({ id: post.id, commentCount: (post.commentCount ?? 0) + 1 }));
  return { ok: true, moderationStatus: status };
}

export async function flagPost(ctx: Ctx) {
  requireUser(ctx);
  const c = await db();
  const post = must(await c.models.Post.get({ id: String(ctx.args.postId) }));
  if (!post) throw new UserError('not_found');
  const reports = (post.reports ?? 0) + 1;
  const hold = reports >= 2 && post.moderationStatus === 'APPROVED';
  must(await c.models.Post.update({ id: post.id, reports, ...(hold ? { moderationStatus: 'PENDING', moderationReason: 'reported_by_users' } : {}) }));
  await adminAlert({
    kind: 'post_reported', refId: post.id, link: '/admin', titleEn: `Post reported (${reports})`, titleHi: `पोस्ट की शिकायत (${reports})`,
    bodyEn: post.textOriginal.slice(0, 140), bodyHi: post.textOriginal.slice(0, 140),
  });
  return { ok: true, hidden: hold };
}

export async function moderatePost(ctx: Ctx) {
  const c = await db();
  const post = must(await c.models.Post.get({ id: String(ctx.args.postId) }));
  if (!post) throw new UserError('not_found');
  const approve = ctx.args.approve === true;
  must(await c.models.Post.update({ id: post.id, moderationStatus: approve ? 'APPROVED' : 'BLOCKED_TOXIC', moderationReason: approve ? null : 'admin_review' }));
  if (!approve && post.imageKey) await deleteObject(post.imageKey);
  return { ok: true };
}
