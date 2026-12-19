import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { client, call, type Schema } from '../../lib/api';
import { fmtDateTime } from '../../lib/format';
import { Empty, Notice, PageTitle, Spinner } from '../../components/ui';
import { exportWorkbook, type InsightsData } from './Insights';

type WR = Schema['WeeklyReport']['type'];

export function Authority() {
  const { t, i18n } = useTranslation();
  const [reports, setReports] = useState<WR[] | null>(null);
  const [sel, setSel] = useState<WR | null>(null);
  const [lang, setLang] = useState<'en' | 'hi'>(i18n.language === 'hi' ? 'hi' : 'en');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const sub = client.models.WeeklyReport.observeQuery().subscribe({
      next: ({ items }) => {
        const sorted = [...items].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
        setReports(sorted);
        setSel((cur: WR | null) => cur ?? sorted[0] ?? null);
      },
      error: () => setReports((cur) => cur ?? []),
    });
    return () => sub.unsubscribe();
  }, []);

  const generate = async () => {
    setBusy(true); setMsg(null);
    const r = await call<{ ok: boolean; emailStatus?: string }>(client.mutations.generateWeeklyReport()).catch(() => ({ ok: false }));
    setBusy(false);
    setMsg(r.ok ? { tone: 'ok', text: t('authority.generated', { status: t(`authority.email.${((r as { emailStatus?: string }).emailStatus ?? 'skipped').split(':')[0]}`) }) } : { tone: 'error', text: t('authority.failed') });
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 space-y-6">
      <PageTitle title={t('authority.title')} sub={t('authority.sub')}>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={busy} onClick={() => void generate()}>{busy ? t('authority.generating') : t('authority.generate')}</button>
          <Link to="/insights" className="btn-ghost">{t('authority.insights')}</Link>
          <button className="btn-ghost" onClick={async () => { const d = await call<InsightsData>(client.queries.insights({ days: 28 })); await exportWorkbook(d, 'xlsx'); }}>{t('insights.download')}</button>
        </div>
      </PageTitle>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {!reports ? <Spinner /> : reports.length === 0 ? <Empty title={t('authority.none')} body={t('authority.noneBody')} /> : (
        <div className="grid gap-5 lg:grid-cols-[16rem_1fr]">
          <ul className="space-y-2" aria-label={t('authority.archive')}>
            {reports.map((r) => (
              <li key={r.id}>
                <button aria-pressed={sel?.id === r.id} className={`w-full text-left rounded-[14px] border px-4 py-3 ${sel?.id === r.id ? 'border-ember-500 bg-ember-500/10' : 'border-white/10'}`} onClick={() => setSel(r)}>
                  <span className="block font-semibold">{t('authority.weekOf', { date: r.weekStart })}</span>
                  <span className="block text-sm text-paper/60">{fmtDateTime(r.createdAt, i18n.language)}</span>
                </button>
              </li>
            ))}
          </ul>
          {sel && (
            <article className="rounded-[20px] border border-white/10 bg-paper text-night-900 p-6 space-y-4">
              <div className="flex flex-wrap gap-2">
                <button className={`btn !min-h-12 ${lang === 'en' ? 'bg-night-900 text-paper' : 'border border-night-900/30'}`} onClick={() => setLang('en')}>English</button>
                <button className={`btn !min-h-12 ${lang === 'hi' ? 'bg-night-900 text-paper' : 'border border-night-900/30'}`} onClick={() => setLang('hi')} lang="hi">हिन्दी</button>
                <button className="btn !min-h-12 border border-night-900/30" onClick={async () => { const r = await call<{ url: string }>(client.queries.reportLink({ reportId: sel.id })); window.open(r.url, '_blank'); }}>{t('authority.pdf')}</button>
              </div>
              <p className="text-sm text-night-900/70">{t('authority.sentTo', { to: (sel.sentTo ?? []).filter(Boolean).join(', ') || '—', status: sel.emailStatus ?? '—' })}</p>
              {/* HTML is generated server-side from computed stats with every value escaped. */}
              <div className="report-html space-y-3 [&_h1]:text-2xl [&_h1]:font-extrabold [&_h2]:text-lg [&_h2]:font-bold [&_h2]:mt-4 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:my-1" lang={lang}
                dangerouslySetInnerHTML={{ __html: (lang === 'hi' ? sel.htmlHi : sel.htmlEn) ?? '' }} />
            </article>
          )}
        </div>
      )}
    </main>
  );
}
