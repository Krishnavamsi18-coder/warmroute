import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { uploadData } from 'aws-amplify/storage';
import { StorageImage } from '@aws-amplify/ui-react-storage';
import { Flame, MessageCircle, Flag, ImagePlus, BookOpen, Truck, Star, HandHeart, Send } from 'lucide-react';
import { client, call, type Schema } from '../../lib/api';
import { useSession } from '../../app/session';
import { fmtNum, relMinutes } from '../../lib/format';
import { Button, Empty, Notice, Section, Sheet, Skeleton, useToast } from '../../components/ui';
import { BlanketIcon, DiyaIcon, FoldedHandsIcon } from '../../components/icons';

type Post = Schema['Post']['type'];
type Comment = Schema['Comment']['type'];
type Drive = Schema['DriveEvent']['type'];
const TYPES = [
  { k: 'story', Icon: BookOpen },
  { k: 'drive', Icon: Truck },
  { k: 'thanks', Icon: HandHeart },
  { k: 'review', Icon: Star },
] as const;
const PAGE = 12;
const DEFAULT_TAGS = ['#DilliKiRaat', '#EkKambal', '#RainBasera', '#SaathHain'];

/** /saath — the community feed. */
export function Saath() {
  const { t } = useTranslation();
  const toast = useToast();
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [epoch, setEpoch] = useState(0);
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sub = client.models.Post.observeQuery().subscribe({ next: ({ items }) => setPosts(items), error: () => setPosts((cur) => cur ?? []) });
    return () => sub.unsubscribe();
  }, [epoch]);

  const visible = useMemo(() => (posts ?? [])
    .filter((p) => p.moderationStatus === 'APPROVED' && (!tag || (p.textOriginal ?? '').toLowerCase().includes(tag.toLowerCase())))
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')), [posts, tag]);
  const tags = useMemo(() => {
    const counts = new Map<string, number>();
    (posts ?? []).forEach((p) => (p.textOriginal ?? '').match(/#[\p{L}\p{N}_]+/gu)?.forEach((h) => counts.set(h, (counts.get(h) ?? 0) + 1)));
    const found = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([h]) => h);
    return [...new Set([...found, ...DEFAULT_TAGS])].slice(0, 6);
  }, [posts]);

  // Infinite scroll over the live list.
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setShown((n) => n + PAGE); }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [visible.length]);

  const refresh = useCallback(() => { setShown(PAGE); setEpoch((x) => x + 1); toast(t('saath.refreshed'), 'info'); }, [toast, t]);
  const page = visible.slice(0, shown);

  return (
    <main className="pb-24">
      <PullToRefresh onRefresh={refresh} />
      <Section className="py-8">
        <h1 className="text-5xl sm:text-6xl">{t('saath.title')}</h1>
        <p className="mt-2 max-w-[56ch] text-lg text-snow/75">{t('saath.sub')}</p>
      </Section>
      <Section><DrivesRail /></Section>
      <Section className="mt-8 grid gap-8 lg:grid-cols-[1fr_320px] lg:items-start">
        <div className="order-2 lg:order-1">
          <div className="flex gap-2 overflow-x-auto pb-2" role="group" aria-label={t('saath.trending')}>
            <button type="button" aria-pressed={!tag} onClick={() => setTag(null)} className={`min-h-12 shrink-0 rounded-full border px-4 ${!tag ? 'border-ember-500 text-ember-400' : 'border-white/15'}`}>{t('saath.allTags')}</button>
            {tags.map((h) => <button key={h} type="button" aria-pressed={tag === h} onClick={() => { setTag(tag === h ? null : h); setShown(PAGE); }} className={`min-h-12 shrink-0 rounded-full border px-4 ${tag === h ? 'border-ember-500 text-ember-400' : 'border-white/15'}`}>{h}</button>)}
          </div>
          {!posts && <div className="mt-6 columns-1 gap-4 md:columns-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="mb-4 h-48 break-inside-avoid" />)}</div>}
          {posts && visible.length === 0 && <div className="mt-6"><Empty title={t('community.emptyTitle')} body={t('community.emptyBody')} /></div>}
          <div className="mt-6 columns-1 gap-4 md:columns-2">
            {page.map((p, i) => (
              <div key={p.id} className="mb-4 break-inside-avoid">
                <FadeUp delay={(i % PAGE) * 60}><PostCard post={p} /></FadeUp>
                {(i + 1) % 6 === 0 && <SloganBanner n={(i + 1) / 6} />}
              </div>
            ))}
          </div>
          {posts && visible.length > 0 && (
            <div ref={sentinel} className="py-8 text-center text-snow/60" aria-live="polite">
              {shown < visible.length ? t('saath.loadingMore') : t('saath.end')}
            </div>
          )}
        </div>
        <aside className="order-1 lg:sticky lg:top-24 lg:order-2"><Composer /></aside>
      </Section>
    </main>
  );
}

/** Cards fade up once as they scroll in (300 ms, staggered), never re-triggering. */
function FadeUp({ children, delay }: { children: React.ReactNode; delay: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setOn(true); io.disconnect(); } }, { threshold: 0.1 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={`fade-up ${on ? 'is-in' : ''}`} style={{ transitionDelay: `${Math.min(delay, 360)}ms` }}>{children}</div>;
}

function SloganBanner({ n }: { n: number }) {
  const { t } = useTranslation();
  const k = ((n - 1) % 5) + 1;
  return (
    <div className="mb-4 break-inside-avoid rounded-md bg-ember-500 p-6 text-ink">
      <BlanketIcon className="h-8 w-8" />
      <p className="mt-4 font-display text-3xl leading-tight">{t(`home.slogan${k}`)}</p>
    </div>
  );
}

/* ───────────── Drives rail ───────────── */

function useCountdown(target: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(id); }, []);
  const ms = target - now;
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3_600_000), m = Math.floor((ms % 3_600_000) / 60_000);
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : `${h}h ${m}m`;
}

function driveStart(d: Drive) {
  const hm = /(\d{1,2}):(\d{2})/.exec(d.timeWindow ?? '') ?? ['', '19', '00'];
  return new Date(`${d.date ?? new Date().toISOString().slice(0, 10)}T${hm[1].padStart(2, '0')}:${hm[2]}:00+05:30`).getTime();
}

function DrivesRail() {
  const { t } = useTranslation();
  const [drives, setDrives] = useState<Drive[] | null>(null);
  const [open, setOpen] = useState<Drive | null>(null);
  useEffect(() => {
    const sub = client.models.DriveEvent.observeQuery().subscribe({ next: ({ items }) => setDrives(items), error: () => setDrives((cur) => cur ?? []) });
    return () => sub.unsubscribe();
  }, []);
  const list = useMemo(() => (drives ?? []).filter((d) => d.status !== 'DONE').sort((a, b) => (a.status === 'LIVE' ? -1 : 0) - (b.status === 'LIVE' ? -1 : 0) || driveStart(a) - driveStart(b)), [drives]);
  return (
    <section aria-labelledby="drives-title">
      <h2 id="drives-title" className="text-xl">{t('saath.drives')}</h2>
      <ul className="mt-4 flex gap-4 overflow-x-auto pb-2">
        {!drives && [0, 1, 2, 3].map((i) => <li key={i}><Skeleton className="h-20 w-20 !rounded-full" /></li>)}
        {drives && list.length === 0 && <li className="text-snow/60">{t('saath.noDrives')}</li>}
        {list.map((d) => (
          <li key={d.id} className="shrink-0">
            <button type="button" onClick={() => setOpen(d)} className="flex w-24 flex-col items-center gap-2 text-center">
              <span className={`grid h-20 w-20 place-items-center rounded-full p-1 ${d.status === 'LIVE' ? 'bg-[conic-gradient(#FF8A3D,#F06A1F,#FFD9B8,#FF8A3D)]' : 'bg-frost-400/50'}`}>
                <span className="grid h-full w-full place-items-center rounded-full bg-night-900"><BlanketIcon className={`h-8 w-8 ${d.status === 'LIVE' ? 'text-ember-500' : 'text-frost-300'}`} /></span>
              </span>
              <span className="line-clamp-2 text-sm leading-tight">{d.title}</span>
              {d.status === 'LIVE' && <span className="rounded-full bg-ember-500 px-2 text-xs font-semibold text-ink">{t('saath.live')}</span>}
            </button>
          </li>
        ))}
      </ul>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.title ?? ''}>{open && <DriveCard drive={open} />}</Sheet>
    </section>
  );
}

function DriveCard({ drive }: { drive: Drive }) {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const toast = useToast();
  const [going, setGoing] = useState((drive.volunteerIds ?? []).includes(s.userId ?? ''));
  const [count, setCount] = useState((drive.volunteerIds ?? []).filter(Boolean).length);
  const [busy, setBusy] = useState(false);
  const countdown = useCountdown(driveStart(drive));
  const planned = drive.blanketsPlanned ?? 0, done = drive.blanketsHandedOver ?? 0;
  const L = i18n.language;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className={`rounded-full px-2 py-1 font-semibold ${drive.status === 'LIVE' ? 'bg-ember-500 text-ink' : 'bg-frost-400/15 text-frost-300'}`}>{t(`saath.${(drive.status ?? 'PLANNED').toLowerCase()}`)}</span>
        <span className="text-snow/70">{drive.date} · {drive.timeWindow}</span>
        <span className="text-snow/70">{countdown ? t('saath.startsIn', { t: countdown }) : t('saath.startedAgo')}</span>
      </div>
      {drive.organizerName && <p className="text-snow/75">{t('saath.organiser', { name: drive.organizerName })}</p>}
      {!!drive.zoneNames?.length && <p><span className="text-snow/60">{t('saath.zones')}: </span>{drive.zoneNames.filter(Boolean).join(', ')}</p>}
      <div>
        <div className="flex justify-between text-sm"><span>{t('saath.progress', { done: fmtNum(done, L), planned: fmtNum(planned, L) })}</span><span className="tabular-nums">{planned ? Math.round((done / planned) * 100) : 0}%</span></div>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={planned} aria-valuenow={done}>
          <div className="h-full rounded-full bg-ember-500 transition-[width] duration-600" style={{ width: `${planned ? Math.min(100, (done / planned) * 100) : 0}%` }} />
        </div>
      </div>
      <div className="flex items-center gap-4">
        <div className="flex -space-x-2" aria-hidden>
          {Array.from({ length: Math.min(5, count) }, (_, i) => <span key={i} className="grid h-10 w-10 place-items-center rounded-full border-2 border-night-800 bg-night-600 text-sm">{String.fromCharCode(65 + ((i * 7) % 26))}</span>)}
        </div>
        <span className="text-snow/75">{t('saath.going', { n: fmtNum(count, L) })}</span>
      </div>
      {drive.status !== 'DONE' && (
        <Button variant={going ? 'ghost' : 'primary'} className="w-full" loading={busy} onClick={async () => {
          setBusy(true);
          const r = await call<{ ok: boolean; joined: boolean; volunteers: number }>(client.mutations.joinDrive({ driveId: drive.id })).catch(() => null);
          if (r?.ok) { setGoing(r.joined); setCount(r.volunteers); } else toast(t('saath.reactFail'), 'error');
          setBusy(false);
        }}>{going ? t('saath.rsvpd') : t('saath.rsvp')}</Button>
      )}
    </div>
  );
}

/* ───────────── Composer ───────────── */

function Composer() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [type, setType] = useState<string>('story');
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [shelterId, setShelterId] = useState('');
  const [shelters, setShelters] = useState<{ id: string; nameEn: string; nameHi: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  useEffect(() => { if (type === 'review' && !shelters.length) client.models.Shelter.list({ limit: 200 }).then((r) => setShelters(r.data.map((x) => ({ id: x.id, nameEn: x.nameEn, nameHi: x.nameHi })))); }, [type, shelters.length]);
  const submit = async () => {
    setBusy(true); setResult(null);
    try {
      let imageKey: string | undefined;
      if (file) imageKey = (await uploadData({ path: ({ identityId }) => `posts/${identityId}/${Date.now()}-${file.name.replace(/[^\w.]/g, '_')}`, data: file, options: { contentType: file.type } }).result).path;
      const r = await call<{ ok: boolean; moderationStatus?: string }>(client.mutations.publishPost({ type, text, imageKey, shelterId: shelterId || undefined, language: i18n.language }));
      const status = r.moderationStatus ?? 'PENDING';
      setResult(status);
      if (status === 'APPROVED') toast(t('community.result.APPROVED'), 'ok');
      if (r.ok) { setText(''); setFile(null); }
    } catch { setResult('ERROR'); }
    setBusy(false);
  };
  return (
    <section className="rounded-md border border-white/10 bg-night-700 p-6" aria-labelledby="composer-title">
      <h2 id="composer-title" className="text-xl">{t('saath.composer')}</h2>
      <div className="mt-4 grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('community.filter')}>
        {TYPES.map(({ k, Icon }) => (
          <button key={k} type="button" role="radio" aria-checked={type === k} onClick={() => setType(k)}
            className={`flex min-h-12 items-center gap-2 rounded-sm border px-4 ${type === k ? 'border-ember-500 bg-ember-500/12 text-ember-400' : 'border-white/15'}`}>
            <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden />{t(`community.types.${k}`)}
          </button>
        ))}
      </div>
      {type === 'review' && (
        <select className="field mt-4" value={shelterId} onChange={(e) => setShelterId(e.target.value)} aria-label={t('community.pickShelter')}>
          <option value="">{t('community.pickShelter')}</option>
          {shelters.map((x) => <option key={x.id} value={x.id}>{i18n.language === 'hi' ? x.nameHi : x.nameEn}</option>)}
        </select>
      )}
      <textarea className="field mt-4 min-h-32 py-4" value={text} onChange={(e) => setText(e.target.value.slice(0, 1000))} placeholder={t('saath.placeholder')} aria-label={t('saath.composer')} />
      <label className="mt-4 flex min-h-12 cursor-pointer items-center gap-2 rounded-sm border border-dashed border-white/20 px-4 text-snow/80 hover:border-white/40">
        <ImagePlus className="h-5 w-5" strokeWidth={1.75} aria-hidden />
        <span className="truncate">{file ? file.name : t('community.photo')}</span>
        <input type="file" accept="image/jpeg,image/png" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <p className="mt-2 text-sm text-ember-400">{t('saath.facesRule')}</p>
      {result && <div className="mt-4"><Notice tone={result === 'APPROVED' ? 'ok' : result === 'PENDING' ? 'info' : 'warn'}>{result === 'BLOCKED_FACE' ? t('saath.facesRule') : t(`community.result.${result}`)}</Notice></div>}
      <Button className="mt-4 w-full" loading={busy} loadingLabel={t('saath.posting')} icon={<Send className="h-5 w-5" strokeWidth={1.75} aria-hidden />}
        disabled={text.trim().length < 3 || (type === 'review' && !shelterId)} onClick={() => void submit()}>{t('community.post')}</Button>
    </section>
  );
}

/* ───────────── Post card and reactions ───────────── */

type Kind = 'warmth' | 'cheer' | 'like' | 'kambal';
const MINE_KEY = 'warmroute.reacted';
const mine = () => new Set<string>(JSON.parse(localStorage.getItem(MINE_KEY) ?? '[]'));

function PostCard({ post }: { post: Post }) {
  const { t, i18n } = useTranslation();
  const s = useSession();
  const toast = useToast();
  const [counts, setCounts] = useState<Record<Kind, number>>({ warmth: post.warmth ?? 0, cheer: post.cheers ?? 0, like: post.likes ?? 0, kambal: post.kambals ?? 0 });
  const [active, setActive] = useState(() => { const m = mine(); return { warmth: m.has(`${post.id}:warmth`), cheer: m.has(`${post.id}:cheer`), like: m.has(`${post.id}:like`), kambal: m.has(`${post.id}:kambal`) }; });
  const [glow, setGlow] = useState(false);
  const [translated, setTranslated] = useState<string | null>(post.translatedTo === i18n.language ? post.textTranslated ?? null : null);
  const [transNote, setTransNote] = useState<string | null>(null);
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [cText, setCText] = useState('');
  const [flagged, setFlagged] = useState(false);
  const target = i18n.language === 'hi' ? 'hi' : 'en';
  const needsTranslate = (post.language ?? 'en') !== target;
  const journey = post.authorName === 'WarmRoute' && post.type === 'drive';

  const react = async (kind: Kind) => {
    if (kind === 'warmth' && active.warmth) return;
    const was = active[kind];
    // Optimistic: flip and count now, settle with the server's number.
    setActive((a) => ({ ...a, [kind]: !was }));
    setCounts((c) => ({ ...c, [kind]: Math.max(0, c[kind] + (was ? -1 : 1)) }));
    const r = await call<{ ok: boolean; active: boolean; count: number }>(client.mutations.reactPost({ postId: post.id, kind })).catch(() => null);
    if (!r?.ok) {
      setActive((a) => ({ ...a, [kind]: was }));
      setCounts((c) => ({ ...c, [kind]: Math.max(0, c[kind] + (was ? 1 : -1)) }));
      toast(t('saath.reactFail'), 'error');
      return;
    }
    setCounts((c) => ({ ...c, [kind]: r.count }));
    setActive((a) => ({ ...a, [kind]: r.active }));
    const m = mine(); const key = `${post.id}:${kind}`;
    if (r.active) m.add(key); else m.delete(key);
    localStorage.setItem(MINE_KEY, JSON.stringify([...m]));
  };

  return (
    <article className={`post-card relative overflow-hidden rounded-md border bg-night-700 p-6 ${glow || active.warmth ? 'border-ember-500/70' : 'border-white/10'} ${glow ? 'is-glowing' : ''}`}>
      <header className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-2">
          <span className={`grid h-10 w-10 place-items-center rounded-full ${journey ? 'bg-ember-500 text-ink' : 'bg-night-600'} font-semibold`}>{journey ? <BlanketIcon className="h-5 w-5" /> : (post.authorName ?? '?').slice(0, 1).toUpperCase()}</span>
          <div>
            <p className="font-semibold leading-tight">{journey ? t('saath.journey') : post.authorName} {post.authorTier === 'honor' && <span className="ml-1 rounded-full border border-ember-400 px-2 text-xs text-ember-400">{t('tier.honor')}</span>}</p>
            <p className="text-sm text-snow/60">{t(`community.types.${post.type ?? 'story'}`)} · {relMinutes(post.createdAt, i18n.language)}</p>
          </div>
        </div>
      </header>
      <p className="mt-4 whitespace-pre-line text-lg leading-relaxed" lang={translated ? target : post.language ?? undefined}>{translated ?? post.textOriginal}</p>
      {post.imageKey && <StorageImage path={post.imageKey} alt={t('community.imageAlt')} className="mt-4 max-h-80 w-full rounded-sm object-cover" />}
      {needsTranslate && (
        <div className="mt-2 flex items-center gap-4">
          <button type="button" className="min-h-12 text-ember-400 underline underline-offset-4" onClick={async () => {
            if (translated) { setTranslated(null); return; }
            if (post.translatedTo === target && post.textTranslated) { setTranslated(post.textTranslated); return; }
            const r = await call<{ text: string; translated: boolean; sourceLanguage: string }>(client.mutations.translateText({ text: post.textOriginal, target, postId: post.id })).catch(() => null);
            if (r?.translated) setTranslated(r.text); else setTransNote(t('community.originalShown', { lang: t(`langName.${r?.sourceLanguage ?? post.language ?? 'en'}`) }));
          }}>{translated ? t('community.showOriginal') : t('community.translate')}</button>
          {transNote && <span className="text-sm text-snow/60">{transNote}</span>}
        </div>
      )}
      <footer className="mt-4 flex flex-wrap items-center gap-2">
        <WarmthButton count={counts.warmth} sent={active.warmth} onHolding={setGlow} onSend={() => void react('warmth')} />
        <ReactButton label={t('saath.garmi')} count={counts.cheer} on={active.cheer} onClick={() => void react('cheer')} icon={<Flame className="h-5 w-5" strokeWidth={1.75} aria-hidden />} />
        <ReactButton label={t('saath.shukriya')} count={counts.like} on={active.like} onClick={() => void react('like')} icon={<FoldedHandsIcon className="h-5 w-5" />} />
        <ReactButton label={t('saath.kambal')} count={counts.kambal} on={active.kambal} onClick={() => void react('kambal')} icon={<BlanketIcon className="h-5 w-5" />} />
        <button type="button" className="btn-ghost !min-h-12 !px-4" aria-expanded={!!comments}
          onClick={async () => setComments(comments ? null : (await client.models.Comment.commentsByPost({ postId: post.id })).data.filter((c) => c.moderationStatus === 'APPROVED'))}>
          <MessageCircle className="h-5 w-5" strokeWidth={1.75} aria-hidden />{fmtNum(post.commentCount ?? 0, i18n.language)}<span className="sr-only">{t('community.comments', { n: post.commentCount ?? 0 })}</span>
        </button>
        {!journey && (
          <button type="button" className="ml-auto grid min-h-12 min-w-12 place-items-center text-snow/50 hover:text-snow" disabled={flagged} aria-label={flagged ? t('community.reported') : t('community.report')}
            onClick={async () => { await call(client.mutations.flagPost({ postId: post.id })).catch(() => null); setFlagged(true); toast(t('community.reported'), 'info'); }}>
            <Flag className="h-4 w-4" strokeWidth={1.75} aria-hidden />
          </button>
        )}
      </footer>
      {comments && (
        <div className="mt-4 space-y-2 border-t border-white/8 pt-4">
          {comments.map((c) => <p key={c.id}><span className="font-semibold">{c.authorName}:</span> {c.text}</p>)}
          {s.signedIn && (
            <form className="flex gap-2" onSubmit={async (e) => {
              e.preventDefault();
              const r = await call<{ ok: boolean; moderationStatus?: string }>(client.mutations.addComment({ postId: post.id, text: cText })).catch(() => null);
              if (r?.ok) { if (r.moderationStatus === 'APPROVED') setComments([...comments, { id: `${Date.now()}`, authorName: (s.profile?.displayName as string) ?? '', text: cText } as Comment]); setCText(''); }
              else toast(t('saath.reactFail'), 'error');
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

function ReactButton({ label, count, on, onClick, icon }: { label: string; count: number; on: boolean; onClick: () => void; icon: React.ReactNode }) {
  const { i18n } = useTranslation();
  return (
    <button type="button" aria-pressed={on} aria-label={`${label} (${count})`} onClick={onClick}
      className={`inline-flex min-h-12 items-center gap-2 rounded-full border px-4 ${on ? 'border-ember-500 bg-ember-500/12 text-ember-400' : 'border-white/12 hover:border-white/30'}`}>
      {icon}<span className="tabular-nums">{fmtNum(count, i18n.language)}</span>
    </button>
  );
}

/** Press and hold 600 ms to send warmth: the card glows and small embers rise. Keyboard: hold Space/Enter. */
function WarmthButton({ count, sent, onHolding, onSend }: { count: number; sent: boolean; onHolding: (v: boolean) => void; onSend: () => void }) {
  const { t, i18n } = useTranslation();
  const [p, setP] = useState(0);
  const raf = useRef(0);
  const start = useRef(0);
  const [burst, setBurst] = useState(0);
  const stop = () => { cancelAnimationFrame(raf.current); raf.current = 0; setP(0); onHolding(false); };
  const begin = () => {
    if (sent || raf.current) return;
    start.current = performance.now(); onHolding(true);
    const step = () => {
      const v = Math.min(1, (performance.now() - start.current) / 600);
      setP(v);
      if (v >= 1) { stop(); setBurst((b) => b + 1); navigator.vibrate?.(20); onSend(); return; }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  return (
    <button type="button" aria-pressed={sent} aria-label={`${sent ? t('saath.warmthSent') : `${t('saath.sendWarmth')}, ${t('saath.holdHint')}`} (${count})`}
      onPointerDown={begin} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); begin(); } }} onKeyUp={stop}
      className={`relative inline-flex min-h-12 touch-none select-none items-center gap-2 overflow-hidden rounded-full border px-4 ${sent ? 'border-ember-500 bg-ember-500 text-ink' : 'border-ember-500/50 text-ember-400'}`}>
      <span className="absolute inset-y-0 left-0 bg-ember-500/25" style={{ width: `${p * 100}%` }} aria-hidden />
      <DiyaIcon className="relative h-5 w-5" lit />
      <span className="relative">{sent ? t('saath.warmthSent') : t('saath.sendWarmth')}</span>
      <span className="relative tabular-nums">{fmtNum(count, i18n.language)}</span>
      {burst > 0 && <span key={burst} className="embers pointer-events-none absolute inset-0" aria-hidden>{[0, 1, 2, 3, 4].map((i) => <i key={i} style={{ left: `${20 + i * 15}%`, animationDelay: `${i * 60}ms` }} />)}</span>}
    </button>
  );
}

/* ───────────── Pull to refresh (phones): a diya lights as you pull ───────────── */

function PullToRefresh({ onRefresh }: { onRefresh: () => void }) {
  const { t } = useTranslation();
  const [pull, setPull] = useState(0);
  const startY = useRef<number | null>(null);
  useEffect(() => {
    const down = (e: TouchEvent) => { startY.current = window.scrollY <= 0 ? e.touches[0].clientY : null; };
    const move = (e: TouchEvent) => { if (startY.current == null) return; const d = e.touches[0].clientY - startY.current; setPull(Math.max(0, Math.min(120, d * 0.5))); };
    const up = () => { if (startY.current != null && pull >= 80) onRefresh(); startY.current = null; setPull(0); };
    window.addEventListener('touchstart', down, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', up);
    return () => { window.removeEventListener('touchstart', down); window.removeEventListener('touchmove', move); window.removeEventListener('touchend', up); };
  }, [pull, onRefresh]);
  if (pull <= 0) return null;
  const ready = pull >= 80;
  return (
    <div className="flex flex-col items-center gap-2 overflow-hidden text-sm text-snow/75" style={{ height: pull }} aria-live="polite">
      <DiyaIcon lit={ready} className={`mt-4 h-10 w-10 ${ready ? 'text-ember-500' : 'text-snow/40'}`} />
      {ready ? t('saath.release') : t('saath.pull')}
    </div>
  );
}
