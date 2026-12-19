import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { uploadData } from 'aws-amplify/storage';
import { StorageImage } from '@aws-amplify/ui-react-storage';
import { client, call, type Schema } from '../../lib/api';
import { useSession } from '../../app/session';
import { relMinutes } from '../../lib/format';
import { Empty, Notice, PageTitle, Skeleton } from '../../components/ui';

type Post = Schema['Post']['type'];
type Comment = Schema['Comment']['type'];
const TYPES = ['story', 'drive', 'review', 'thanks'] as const;

export function Community() {
  const { t } = useTranslation();
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [filter, setFilter] = useState<string>('all');
  useEffect(() => {
    const sub = client.models.Post.observeQuery().subscribe({ next: ({ items }) => setPosts(items), error: () => setPosts((cur) => cur ?? []) });
    return () => sub.unsubscribe();
  }, []);
  const visible = (posts ?? []).filter((p) => p.moderationStatus === 'APPROVED' && (filter === 'all' || p.type === filter)).sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  return (
    <main className="mx-auto max-w-2xl px-4 py-6 space-y-6">
      <PageTitle title={t('community.title')} sub={t('community.sub')} />
      <Composer />
      <div className="flex gap-2 overflow-x-auto" role="group" aria-label={t('community.filter')}>
        {['all', ...TYPES].map((k) => (
          <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)} className={`min-h-12 px-4 rounded-full border shrink-0 ${filter === k ? 'border-ember-500 text-ember-400' : 'border-white/15'}`}>{t(`community.types.${k}`)}</button>
        ))}
      </div>
      <div className="space-y-4">
        {!posts && [0, 1, 2].map((i) => <Skeleton key={i} className="h-36" />)}
        {posts && visible.length === 0 && <Empty title={t('community.emptyTitle')} body={t('community.emptyBody')} />}
        {visible.map((p) => <PostCard key={p.id} post={p} />)}
      </div>
    </main>
  );
}

function Composer() {
  const { t, i18n } = useTranslation();
  const [type, setType] = useState<string>('story');
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [shelterId, setShelterId] = useState('');
  const [shelters, setShelters] = useState<{ id: string; nameEn: string; nameHi: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  useEffect(() => { if (type === 'review' && !shelters.length) client.models.Shelter.list({ limit: 200 }).then((r) => setShelters(r.data.map((x) => ({ id: x.id, nameEn: x.nameEn, nameHi: x.nameHi })))); }, [type, shelters.length]);
  return (
    <section className="rounded-[20px] border border-white/10 bg-night-800/60 p-4 space-y-3">
      <div className="flex gap-2 overflow-x-auto">
        {TYPES.map((k) => <button key={k} aria-pressed={type === k} onClick={() => setType(k)} className={`min-h-12 px-4 rounded-full border shrink-0 ${type === k ? 'border-ember-500 bg-ember-500/15' : 'border-white/15'}`}>{t(`community.types.${k}`)}</button>)}
      </div>
      {type === 'review' && (
        <select className="field" value={shelterId} onChange={(e) => setShelterId(e.target.value)} aria-label={t('community.pickShelter')}>
          <option value="">{t('community.pickShelter')}</option>
          {shelters.map((x) => <option key={x.id} value={x.id}>{i18n.language === 'hi' ? x.nameHi : x.nameEn}</option>)}
        </select>
      )}
      <textarea className="field min-h-24 py-3" value={text} onChange={(e) => setText(e.target.value.slice(0, 1000))} placeholder={t('community.placeholder')} aria-label={t('community.placeholder')} />
      <label className="block text-sm">
        <span className="block mb-1 text-paper/80">{t('community.photo')}</span>
        <input type="file" accept="image/jpeg,image/png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full file:mr-3 file:min-h-12 file:rounded-xl file:border-0 file:bg-night-600 file:px-4 file:text-paper" />
      </label>
      <p className="text-sm text-ember-400">{t('community.dignity')}</p>
      {result && <Notice tone={result === 'APPROVED' ? 'ok' : result === 'PENDING' ? 'info' : 'warn'}>{t(`community.result.${result}`)}</Notice>}
      <button className="btn-primary w-full" disabled={busy || text.trim().length < 3 || (type === 'review' && !shelterId)} onClick={async () => {
        setBusy(true); setResult(null);
        try {
          let imageKey: string | undefined;
          if (file) imageKey = (await uploadData({ path: ({ identityId }) => `posts/${identityId}/${Date.now()}-${file.name.replace(/[^\w.]/g, '_')}`, data: file, options: { contentType: file.type } }).result).path;
          const r = await call<{ ok: boolean; moderationStatus?: string }>(client.mutations.publishPost({ type, text, imageKey, shelterId: shelterId || undefined, language: i18n.language }));
          setResult(r.moderationStatus ?? 'PENDING');
          if (r.ok) { setText(''); setFile(null); }
        } catch { setResult('ERROR'); }
        setBusy(false);
      }}>{busy ? t('common.sending') : t('community.post')}</button>
    </section>
  );
}

function PostCard({ post }: { post: Post }) {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const [likes, setLikes] = useState(post.likes ?? 0);
  const [cheers, setCheers] = useState(post.cheers ?? 0);
  const [translated, setTranslated] = useState<string | null>(post.translatedTo === i18n.language ? post.textTranslated ?? null : null);
  const [transNote, setTransNote] = useState<string | null>(null);
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [cText, setCText] = useState('');
  const [flagged, setFlagged] = useState(false);
  const target = i18n.language === 'hi' ? 'hi' : 'en';
  const needsTranslate = (post.language ?? 'en') !== target;

  const react = async (kind: 'like' | 'cheer') => {
    const r = await call<{ ok: boolean; count: number }>(client.mutations.reactPost({ postId: post.id, kind })).catch(() => null);
    if (r?.ok) (kind === 'like' ? setLikes : setCheers)(r.count);
  };
  return (
    <article className="rounded-[20px] border border-white/10 bg-night-800/50 p-5 space-y-3">
      <header className="flex items-center justify-between gap-3">
        <p className="font-semibold">{post.authorName} {post.authorTier === 'honor' && <span className="ml-1 rounded-full border border-ember-400 px-2 text-xs text-ember-400">{t('tier.honor')}</span>}</p>
        <p className="text-sm text-paper/60">{t(`community.types.${post.type ?? 'story'}`)} · {relMinutes(post.createdAt, i18n.language)}</p>
      </header>
      <p className="text-lg leading-relaxed whitespace-pre-line" lang={post.language ?? undefined}>{translated ?? post.textOriginal}</p>
      {post.imageKey && <StorageImage path={post.imageKey} alt={t('community.imageAlt')} className="rounded-xl max-h-80 w-full object-cover" />}
      {needsTranslate && (
        <div className="flex items-center gap-3">
          <button className="text-ember-400 underline min-h-12" onClick={async () => {
            if (translated) { setTranslated(null); return; }
            const r = await call<{ text: string; translated: boolean; sourceLanguage: string }>(client.mutations.translateText({ text: post.textOriginal, target, postId: post.id })).catch(() => null);
            if (r?.translated) setTranslated(r.text); else setTransNote(t('community.originalShown', { lang: t(`langName.${r?.sourceLanguage ?? post.language ?? 'en'}`) }));
          }}>{translated ? t('community.showOriginal') : t('community.translate')}</button>
          {transNote && <span className="text-sm text-paper/60">{transNote}</span>}
        </div>
      )}
      <footer className="flex flex-wrap items-center gap-2">
        <button className="btn-ghost !min-h-12" onClick={() => void react('like')} aria-label={t('community.like')}>♥ {likes}</button>
        <button className="btn-ghost !min-h-12" onClick={() => void react('cheer')} aria-label={t('community.cheer')}>🔥 {cheers}</button>
        <button className="btn-ghost !min-h-12" onClick={async () => setComments(comments ? null : (await client.models.Comment.commentsByPost({ postId: post.id })).data.filter((c) => c.moderationStatus === 'APPROVED'))}>{t('community.comments', { n: post.commentCount ?? 0 })}</button>
        <button className="ml-auto text-sm text-paper/60 underline min-h-12" disabled={flagged} onClick={async () => { await call(client.mutations.flagPost({ postId: post.id })).catch(() => null); setFlagged(true); }}>{flagged ? t('community.reported') : t('community.report')}</button>
      </footer>
      {comments && (
        <div className="space-y-2 border-t border-white/8 pt-3">
          {comments.map((c) => <p key={c.id}><span className="font-semibold">{c.authorName}:</span> {c.text}</p>)}
          {s.signedIn && (
            <form className="flex gap-2" onSubmit={async (e) => {
              e.preventDefault();
              const r = await call<{ ok: boolean; moderationStatus?: string; error?: string }>(client.mutations.addComment({ postId: post.id, text: cText })).catch(() => null);
              if (r?.ok) { if (r.moderationStatus === 'APPROVED') setComments([...comments, { id: `${Date.now()}`, authorName: (s.profile?.displayName as string) ?? '', text: cText } as Comment]); setCText(''); }
            }}>
              <input className="field" value={cText} onChange={(e) => setCText(e.target.value.slice(0, 400))} placeholder={t('community.addComment')} aria-label={t('community.addComment')} />
              <button className="btn-primary" disabled={!cText.trim()}>{t('community.send')}</button>
            </form>
          )}
        </div>
      )}
    </article>
  );
}
