import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QRCodeSVG } from 'qrcode.react';
import { client, call, json, type Schema } from '../../lib/api';
import { fmtDateTime, relMinutes } from '../../lib/format';
import { useSystemState } from '../../app/useOverview';
import { Empty, Notice, PageTitle, Spinner } from '../../components/ui';

type Tab = 'demo' | 'verify' | 'sos' | 'appeals' | 'moderation' | 'shelters' | 'ai' | 'alerts';
const TABS: Tab[] = ['demo', 'verify', 'sos', 'appeals', 'moderation', 'shelters', 'ai', 'alerts'];
type App = Schema['Application']['type'];
interface Overview {
  applications: App[];
  appeals: (Schema['Appeal']['type'] & { landmark?: string })[];
  pendingPosts: Schema['Post']['type'][];
  alerts: Schema['AdminAlert']['type'][];
  sos: Schema['SosEvent']['type'][];
  officers: { id: string; displayName?: string; ngoName?: string; dutyPartition?: string; activeJobId?: string | null; simulated?: boolean }[];
}

export function Admin() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('demo');
  const [ov, setOv] = useState<Overview | null>(null);
  const load = useCallback(() => call<Overview>(client.queries.adminOverview()).then(setOv).catch(() => null), []);
  useEffect(() => {
    void load();
    const iv = setInterval(load, 15000);
    const sub = client.models.AdminAlert.onCreate().subscribe({ next: () => void load(), error: () => undefined });
    return () => { clearInterval(iv); sub.unsubscribe(); };
  }, [load]);
  const counts: Partial<Record<Tab, number>> = ov ? { verify: ov.applications.length, sos: ov.sos.length, appeals: ov.appeals.length, moderation: ov.pendingPosts.length, alerts: ov.alerts.length } : {};
  return (
    <main className="mx-auto max-w-6xl px-4 py-6 space-y-5">
      <PageTitle title={t('admin.title')} sub={t('admin.sub')} />
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist">
        {TABS.map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-12 px-4 rounded-full border shrink-0 ${tab === k ? 'border-ember-500 bg-ember-500/15 text-ember-400' : 'border-white/15'}`}>
            {t(`admin.tabs.${k}`)}{counts[k] ? <span className="ml-2 rounded-full bg-ember-500 text-night-950 px-2 text-xs font-bold">{counts[k]}</span> : null}
          </button>
        ))}
      </div>
      {!ov ? <Spinner /> : (
        <>
          {tab === 'demo' && <Demo ov={ov} />}
          {tab === 'verify' && <Verify apps={ov.applications} reload={load} />}
          {tab === 'sos' && <SosConsole events={ov.sos} reload={load} />}
          {tab === 'appeals' && <Appeals list={ov.appeals} reload={load} />}
          {tab === 'moderation' && <Moderation posts={ov.pendingPosts} reload={load} />}
          {tab === 'shelters' && <Shelters />}
          {tab === 'ai' && <AiStatus />}
          {tab === 'alerts' && <Alerts list={ov.alerts} />}
        </>
      )}
    </main>
  );
}

function Demo({ ov }: { ov: Overview }) {
  const { t } = useTranslation();
  const st = useSystemState() as { demoRunning?: boolean | null; demoStep?: string | null; coldNightMode?: boolean | null; nightMinTempC?: number | null } | null;
  const [busy, setBusy] = useState<string | null>(null);
  const [out, setOut] = useState<string | null>(null);
  const [delay, setDelay] = useState(8);
  const [temp, setTemp] = useState(4);
  const run = async (action: string, params: Record<string, unknown> = {}) => {
    setBusy(action); setOut(null);
    const r = await call<Record<string, unknown>>(client.mutations.runDemo({ action, params: json(params) })).catch((e: Error) => ({ ok: false, error: e.message }));
    setOut(JSON.stringify(r, null, 2)); setBusy(null);
  };
  let step = '';
  try { step = JSON.parse(st?.demoStep ?? '{}').step ?? ''; } catch { step = ''; }
  const onDuty = ov.officers.filter((o) => o.dutyPartition === 'ON').length;
  return (
    <section className="space-y-5">
      <div className="rounded-[20px] border border-ember-500/50 p-5 space-y-4 bg-[radial-gradient(60%_80%_at_0%_0%,rgba(249,115,22,.15),transparent)]">
        <h2 className="text-2xl font-extrabold">{t('admin.demo.title')}</h2>
        <p className="text-paper/75">{t('admin.demo.body')}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="block mb-1 font-semibold">{t('admin.demo.delay', { s: delay })}</span><input type="range" min={3} max={45} value={delay} onChange={(e) => setDelay(Number(e.target.value))} className="w-full accent-ember-500 min-h-12" /></label>
          <label className="block"><span className="block mb-1 font-semibold">{t('admin.demo.temp', { c: temp })}</span><input type="range" min={1} max={12} value={temp} onChange={(e) => setTemp(Number(e.target.value))} className="w-full accent-ember-500 min-h-12" /></label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={!!busy} onClick={() => void run('demoStart', { acceptDelaySec: delay, tempC: temp, count: 4, includeFalse: true, minutes: 20 })}>{busy === 'demoStart' ? t('common.loading') : t('admin.demo.start')}</button>
          <button className="btn-ghost" disabled={!!busy} onClick={() => void run('demoStop')}>{t('admin.demo.stop')}</button>
          {[0, 1, 2, 3].map((i) => <button key={i} className="btn-ghost" disabled={!!busy} onClick={() => void run('spawnReport', { landmark: i })}>{t(`admin.demo.spawn${i}`)}</button>)}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" disabled={!!busy} onClick={() => void run('refreshOfficers')}>{t('admin.demo.refresh')}</button>
          <button className="btn-ghost" disabled={!!busy} onClick={() => void run('coldNight', { on: !st?.coldNightMode, tempC: temp })}>{st?.coldNightMode ? t('admin.demo.coldOff') : t('admin.demo.coldOn')}</button>
          <button className="btn-ghost" disabled={!!busy} onClick={() => void run('seedAsync')}>{t('admin.demo.reseed')}</button>
        </div>
        <p className="text-sm" aria-live="polite">{st?.demoRunning ? t('admin.demo.running', { step: t(`admin.demo.steps.${step}`, { defaultValue: step }) }) : t('admin.demo.idle')} · {t('admin.demo.onDuty', { n: onDuty })}</p>
        {out && <pre className="max-h-48 overflow-auto rounded-xl bg-night-950 p-3 text-xs text-frost-100">{out}</pre>}
      </div>
      <Notice tone="info">{t('admin.demo.tip')}</Notice>
    </section>
  );
}

function Verify({ apps, reload }: { apps: App[]; reload: () => void }) {
  const { t, i18n } = useTranslation();
  const [sel, setSel] = useState<App | null>(apps[0] ?? null);
  const [docs, setDocs] = useState<{ idCard?: string; letter?: string; selfie?: string } | null>(null);
  const [manual, setManual] = useState<Record<string, 'pass' | 'fail'>>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setDocs(null); setManual({}); setNote('');
    if (sel) call<typeof docs>(client.queries.applicationDocs({ applicationId: sel.id })).then(setDocs).catch(() => setDocs({}));
  }, [sel?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!apps.length) return <Empty title={t('admin.verify.empty')} />;
  const checklist = (sel?.checklist ? (typeof sel.checklist === 'string' ? JSON.parse(sel.checklist) : sel.checklist) : []) as { id: string; labelEn: string; labelHi: string; result: string; detail?: string }[];
  const decide = async (approve: boolean) => {
    if (!sel) return;
    setBusy(true);
    const final = checklist.map((c) => ({ ...c, result: manual[c.id] ?? c.result }));
    await call(client.mutations.decideApplication({ applicationId: sel.id, approve, note, checklist: json(final) })).catch(() => null);
    setBusy(false); setSel(null); reload();
  };
  return (
    <section className="grid gap-5 lg:grid-cols-[18rem_1fr]">
      <ul className="space-y-2">
        {apps.map((a) => (
          <li key={a.id}><button aria-pressed={sel?.id === a.id} onClick={() => setSel(a)} className={`w-full text-left rounded-[14px] border px-4 py-3 ${sel?.id === a.id ? 'border-ember-500 bg-ember-500/10' : 'border-white/10'}`}>
            <span className="block font-semibold">{a.displayName}</span>
            <span className="block text-sm text-paper/60">{t(`roles.${a.kind}`)} · {a.ngoName ?? a.shelterName} · {relMinutes(a.createdAt, i18n.language)}</span>
          </button></li>
        ))}
      </ul>
      {sel && (
        <div className="space-y-4">
          <div className="rounded-[16px] border border-white/10 p-4">
            <p className="text-xl font-bold">{sel.displayName}</p>
            <p className="text-paper/75">{sel.ngoName} · {sel.darpanId} · {sel.designation}{sel.shelterName ? ` · ${sel.shelterName}` : ''}</p>
            <p className="mt-1 text-sm">{t('admin.verify.face')}: <span className="font-bold">{sel.faceMatchScore != null ? `${sel.faceMatchScore}%` : t('admin.verify.faceNA')}</span></p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {(['idCard', 'letter', 'selfie'] as const).map((k) => (
              <figure key={k} className="rounded-[14px] border border-white/10 overflow-hidden bg-night-950">
                {docs === null ? <div className="h-40 grid place-items-center"><Spinner /></div> : docs[k] ? <a href={docs[k]} target="_blank" rel="noreferrer"><img src={docs[k]} alt={t(`apply.doc.${k}`)} className="h-40 w-full object-contain bg-white/5" /></a> : <div className="h-40 grid place-items-center text-paper/50">{t('admin.verify.noDoc')}</div>}
                <figcaption className="px-3 py-2 text-sm">{t(`apply.doc.${k}`)}</figcaption>
              </figure>
            ))}
          </div>
          <p className="text-xs text-paper/55">{t('admin.verify.linksExpire')}</p>
          <ul className="space-y-2">
            {checklist.map((c) => {
              const r = manual[c.id] ?? c.result;
              return (
                <li key={c.id} className="rounded-[12px] bg-night-800/60 px-4 py-3 flex flex-wrap items-center gap-3">
                  <span className={`font-bold w-20 ${r === 'pass' ? 'text-ok-500' : r === 'fail' ? 'text-danger-500' : 'text-frost-300'}`}>{t(`apply.result.${r}`)}</span>
                  <span className="flex-1 min-w-[12rem]">{i18n.language === 'hi' ? c.labelHi : c.labelEn}{c.detail ? <span className="block text-sm text-paper/60">{c.detail}</span> : null}</span>
                  <span className="flex gap-2">
                    <button className="btn-ghost !min-h-12 text-sm" aria-pressed={manual[c.id] === 'pass'} onClick={() => setManual({ ...manual, [c.id]: 'pass' })}>{t('admin.verify.markPass')}</button>
                    <button className="btn-ghost !min-h-12 text-sm" aria-pressed={manual[c.id] === 'fail'} onClick={() => setManual({ ...manual, [c.id]: 'fail' })}>{t('admin.verify.markFail')}</button>
                  </span>
                </li>
              );
            })}
          </ul>
          <button className="btn-ghost" disabled={busy} onClick={async () => { setBusy(true); await call(client.mutations.verifyApplication({ applicationId: sel.id })).catch(() => null); setBusy(false); reload(); }}>{t('admin.verify.rerun')}</button>
          <textarea className="field min-h-20 py-3" placeholder={t('admin.verify.note')} value={note} onChange={(e) => setNote(e.target.value)} />
          <Notice tone="info">{t('admin.verify.human')}</Notice>
          <div className="grid grid-cols-2 gap-3">
            <button className="btn-danger" disabled={busy} onClick={() => void decide(false)}>{t('admin.verify.reject')}</button>
            <button className="btn bg-ok-500 text-night-950 font-bold" disabled={busy} onClick={() => void decide(true)}>{t('admin.verify.approve')}</button>
          </div>
        </div>
      )}
    </section>
  );
}

function SosConsole({ events, reload }: { events: Schema['SosEvent']['type'][]; reload: () => void }) {
  const { t, i18n } = useTranslation();
  if (!events.length) return <Empty title={t('admin.sos.empty')} />;
  return (
    <ul className="space-y-3">
      {events.map((e) => (
        <li key={e.id} className={`rounded-[16px] border p-4 ${e.status === 'OPEN' ? 'border-danger-500 bg-danger-500/10' : 'border-white/10'}`}>
          <p className="font-bold">{e.userName} · {t(`roles.${e.role ?? 'CITIZEN'}`)} · {t(`sosStatus.${e.status}`)}</p>
          <p className="text-sm text-paper/70">{fmtDateTime(e.at, i18n.language)} · {t('admin.sos.emails', { sent: e.emailsSent ?? 0, failed: e.emailsFailed ?? 0 })}</p>
          {e.jobSummary && <p className="text-sm mt-1">{e.jobSummary}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            {e.lat != null && <a className="btn-ghost !min-h-12" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${e.lat},${e.lng}`}>{t('admin.sos.map')}</a>}
            {e.status === 'OPEN' && <button className="btn-primary !min-h-12" onClick={async () => { await call(client.mutations.updateSos({ sosId: e.id, action: 'ACK' })); reload(); }}>{t('admin.sos.ack')}</button>}
            <button className="btn-ghost !min-h-12" onClick={async () => { await call(client.mutations.updateSos({ sosId: e.id, action: 'CLOSE' })); reload(); }}>{t('admin.sos.close')}</button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Appeals({ list, reload }: { list: Overview['appeals']; reload: () => void }) {
  const { t } = useTranslation();
  if (!list.length) return <Empty title={t('admin.appeals.empty')} />;
  return (
    <ul className="space-y-3">
      {list.map((a) => (
        <li key={a.id} className="rounded-[16px] border border-white/10 p-4 space-y-2">
          <p className="font-semibold">{a.landmark}</p>
          <p className="text-sm"><span className="text-paper/60">{t('admin.appeals.officer')}: </span>{a.falseReason}</p>
          <p className="text-sm"><span className="text-paper/60">{t('admin.appeals.reporter')}: </span>{a.reason}</p>
          <div className="flex gap-2">
            <button className="btn bg-ok-500 text-night-950" onClick={async () => { await call(client.mutations.decideAppeal({ appealId: a.id, uphold: true })); reload(); }}>{t('admin.appeals.uphold')}</button>
            <button className="btn-ghost" onClick={async () => { await call(client.mutations.decideAppeal({ appealId: a.id, uphold: false })); reload(); }}>{t('admin.appeals.reject')}</button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Moderation({ posts, reload }: { posts: Schema['Post']['type'][]; reload: () => void }) {
  const { t } = useTranslation();
  if (!posts.length) return <Empty title={t('admin.moderation.empty')} />;
  return (
    <ul className="space-y-3">
      {posts.map((p) => (
        <li key={p.id} className="rounded-[16px] border border-white/10 p-4 space-y-2">
          <p className="text-sm text-paper/60">{p.authorName} · {p.moderationReason}</p>
          <p>{p.textOriginal}</p>
          <div className="flex gap-2">
            <button className="btn bg-ok-500 text-night-950" onClick={async () => { await call(client.mutations.moderatePost({ postId: p.id, approve: true })); reload(); }}>{t('admin.moderation.approve')}</button>
            <button className="btn-danger" onClick={async () => { await call(client.mutations.moderatePost({ postId: p.id, approve: false })); reload(); }}>{t('admin.moderation.block')}</button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Shelters() {
  const { t, i18n } = useTranslation();
  const [list, setList] = useState<Schema['Shelter']['type'][]>([]);
  const [poster, setPoster] = useState<Schema['Shelter']['type'] | null>(null);
  useEffect(() => { client.models.Shelter.list({ limit: 200 }).then((r) => setList(r.data)); }, []);
  const url = (id: string) => `${window.location.origin}/feedback/${id}`;
  if (poster) {
    return (
      <section className="space-y-3">
        <div className="flex gap-2 print:hidden"><button className="btn-primary" onClick={() => window.print()}>{t('admin.shelters.print')}</button><button className="btn-ghost" onClick={() => setPoster(null)}>{t('common.back')}</button></div>
        <div className="mx-auto max-w-[560px] rounded-[24px] bg-paper text-night-900 p-10 text-center space-y-4 print:shadow-none">
          <p className="text-3xl font-extrabold">{poster.nameHi}</p>
          <p className="text-xl font-bold">{poster.nameEn}</p>
          <div className="grid place-items-center py-2"><QRCodeSVG value={url(poster.id)} size={260} level="M" /></div>
          <p className="text-2xl font-bold" lang="hi">अपनी राय दें — स्कैन करें</p>
          <p className="text-lg">Tell us how tonight was — scan to give feedback</p>
          <p className="text-sm">{t('admin.shelters.posterNote')}</p>
          <p className="text-xs text-night-900/60 break-all">{url(poster.id)}</p>
        </div>
      </section>
    );
  }
  return (
    <ul className="divide-y divide-white/8 rounded-[16px] border border-white/10">
      {list.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <span className="flex-1 min-w-[12rem]"><span className="block font-semibold">{i18n.language === 'hi' ? s.nameHi : s.nameEn}</span><span className="text-sm text-paper/60">{s.area} · ★ {s.qualityScore?.toFixed(1)} · {s.managerUserId ? t('admin.shelters.managed') : t('admin.shelters.noManager')}</span></span>
          <button className="btn-ghost !min-h-12" onClick={() => setPoster(s)}>{t('admin.shelters.qr')}</button>
        </li>
      ))}
    </ul>
  );
}

function AiStatus() {
  const { t } = useTranslation();
  const [r, setR] = useState<{ aiEnabled: boolean; reachable: boolean; model: string; latencyMs: number; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const probe = async () => { setBusy(true); setR(await call<typeof r>(client.mutations.aiStatus()).catch(() => null)); setBusy(false); };
  useEffect(() => { void probe(); }, []);
  return (
    <section className="space-y-4">
      <div className="rounded-[20px] border border-white/10 p-5 space-y-2">
        <h2 className="text-xl font-bold">{t('admin.ai.title')}</h2>
        {busy || !r ? <Spinner /> : (
          <>
            <p>{t('admin.ai.flag')}: <span className={`font-bold ${r.aiEnabled ? 'text-ok-500' : 'text-ember-400'}`}>{r.aiEnabled ? 'AI_ENABLED=true' : 'AI_ENABLED=false'}</span></p>
            <p>{t('admin.ai.bedrock')}: <span className={`font-bold ${r.reachable ? 'text-ok-500' : 'text-danger-500'}`}>{r.reachable ? t('admin.ai.reachable', { ms: r.latencyMs }) : t('admin.ai.unreachable')}</span> · {r.model}</p>
            {r.error && <pre className="rounded-xl bg-night-950 p-3 text-xs text-red-200 whitespace-pre-wrap">{r.error}</pre>}
            <Notice tone={r.reachable && !r.aiEnabled ? 'ok' : 'info'}>{r.reachable && !r.aiEnabled ? t('admin.ai.canEnable') : t('admin.ai.fallbacks')}</Notice>
          </>
        )}
        <button className="btn-ghost" onClick={() => void probe()}>{t('admin.ai.retry')}</button>
      </div>
    </section>
  );
}

function Alerts({ list }: { list: Schema['AdminAlert']['type'][] }) {
  const { t, i18n } = useTranslation();
  if (!list.length) return <Empty title={t('admin.alerts.empty')} />;
  const hi = i18n.language === 'hi';
  return (
    <ul className="space-y-2">
      {list.map((a) => (
        <li key={a.id} className="rounded-[14px] border border-white/10 px-4 py-3">
          <p className="font-semibold">{hi ? a.titleHi : a.titleEn}</p>
          <p className="text-sm text-paper/75">{hi ? a.bodyHi : a.bodyEn}</p>
          <p className="text-xs text-paper/50">{relMinutes(a.createdAt, i18n.language)}</p>
        </li>
      ))}
    </ul>
  );
}
