import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ScatterChart, Scatter, ZAxis,
} from 'recharts';
import { client, call } from '../../lib/api';
import { fmtNum } from '../../lib/format';
import { MapView } from '../../components/MapView';
import { PageTitle, Spinner, Stat } from '../../components/ui';

/** Validated dark-mode categorical order (dataviz validator: CVD ΔE ≥ 11, contrast ≥ 3:1 on #0F1B33). Never cycled. */
// Validated dark categorical palette (dataviz validator, surface #0F1B33): ember, blue, jade, gold. No purple.
// Multi-series charts show at most four lines; the rest are left out rather than given extra hues.
export const SERIES = ['#e76624', '#338ced', '#00a888', '#d28e05'];
const AXIS = { stroke: 'rgba(245,239,230,.35)', tick: { fill: 'rgba(245,239,230,.75)', fontSize: 12 } };
const GRID = <CartesianGrid stroke="rgba(255,255,255,.07)" vertical={false} />;
const TIP = { contentStyle: { background: '#0F1B33', border: '1px solid rgba(255,255,255,.15)', borderRadius: 12, color: '#F4F6FB' }, labelStyle: { color: '#F4F6FB' }, itemStyle: { color: '#F4F6FB' } };

export interface InsightsData {
  days: number;
  cards: Record<string, number | boolean | null>;
  charts: {
    reportsByHour: { hour: number; reports: number }[];
    outcomesByType: { type: string; count: number }[];
    occupancySeries: Record<string, number | string>[];
    occupancyShelters: string[];
    dispatchDist: { bucket: string; count: number }[];
    helpedVsTemp: { temp: number; helped: number; date: string }[];
    traffic: { date: string; reports: number; activeHelpers: number }[];
  };
  heat: { lat: number; lng: number; demand: number; name: string }[];
  shelters: { nameEn: string; area?: string; bedsTotal: number; bedsOccupied: number; free: number; blanketsInStock: number; qualityScore?: number; ratingSanitation?: number; ratingSafety?: number; feedbackCount?: number; themes?: string }[];
  exportRows: { outcomes: Record<string, unknown>[]; occupancy: Record<string, unknown>[] };
}

function ChartCard({ title, children, table }: { title: string; children: ReactNode; table: ReactNode }) {
  const { t } = useTranslation();
  return (
    <section className="rounded-md border border-white/10 bg-[#0F1B33] p-4">
      <h2 className="font-bold mb-4">{title}</h2>
      <div className="h-64">{children}</div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-paper/70 min-h-12 grid items-center">{t('insights.showTable')}</summary>
        <div className="max-h-56 overflow-auto">{table}</div>
      </details>
    </section>
  );
}

function Table({ rows }: { rows: Record<string, unknown>[] }) {
  if (!rows.length) return null;
  const cols = Object.keys(rows[0]);
  return (
    <table className="w-full text-left tabular-nums">
      <thead><tr>{cols.map((c) => <th key={c} className="py-1 pr-4 text-paper/60 font-semibold">{c}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-white/5">{cols.map((c) => <td key={c} className="py-1 pr-4">{String(r[c] ?? '')}</td>)}</tr>)}</tbody>
    </table>
  );
}

export async function exportWorkbook(d: InsightsData, format: 'xlsx' | 'csv') {
  const XLSX = await import('xlsx');
  const drives = (await client.models.DriveEvent.list({ limit: 500 })).data.map((x) => ({
    title: x.title, date: x.date, status: x.status, planned: x.blanketsPlanned, handed_over: x.blanketsHandedOver, zones: (x.zoneNames ?? []).join('|'), volunteers: (x.volunteerIds ?? []).length,
  }));
  const feedback = d.shelters.map((s) => ({
    shelter: s.nameEn, area: s.area, quality_score: s.qualityScore, sanitation: s.ratingSanitation, safety: s.ratingSafety, feedback_60d: s.feedbackCount,
    themes: s.themes ? Object.entries(JSON.parse(s.themes) as Record<string, number>).filter(([, n]) => n > 0).map(([k, n]) => `${k}:${n}`).join('|') : '',
  }));
  const sheets: [string, Record<string, unknown>[]][] = [['Outcomes', d.exportRows.outcomes], ['Shelter occupancy log', d.exportRows.occupancy], ['Feedback summary', feedback], ['Drives', drives]];
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === 'xlsx') {
    const wb = XLSX.utils.book_new();
    for (const [name, rows] of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ note: 'no rows' }]), name.slice(0, 31));
    XLSX.writeFile(wb, `warmroute-data-${stamp}.xlsx`);
  } else {
    for (const [name, rows] of sheets) {
      const csv = XLSX.utils.sheet_to_csv(XLSX.utils.json_to_sheet(rows));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = `warmroute-${name.toLowerCase().replace(/\s+/g, '-')}-${stamp}.csv`;
      a.click();
    }
  }
}

export function Insights() {
  const { t, i18n } = useTranslation();
  const L = i18n.language;
  const [days, setDays] = useState(28);
  const [d, setD] = useState<InsightsData | null>(null);
  const [exporting, setExporting] = useState(false);
  useEffect(() => { setD(null); call<InsightsData>(client.queries.insights({ days })).then(setD).catch(() => setD(null)); }, [days]);

  if (!d) return <div className="p-8 grid place-items-center"><Spinner /></div>;
  const c = d.cards;
  const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`;
  return (
    <main className="mx-auto max-w-6xl px-4 py-6 space-y-6">
      <PageTitle title={t('insights.title')} sub={t('insights.sub')}>
        <div className="flex flex-wrap gap-2">
          <select className="field !w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label={t('insights.range')}>
            {[7, 14, 28].map((n) => <option key={n} value={n}>{t('insights.lastDays', { n })}</option>)}
          </select>
          <button className="btn-primary" disabled={exporting} onClick={async () => { setExporting(true); await exportWorkbook(d, 'xlsx'); setExporting(false); }}>{t('insights.download')}</button>
          <button className="btn-ghost" onClick={() => void exportWorkbook(d, 'csv')}>{t('insights.csv')}</button>
        </div>
      </PageTitle>
      <p className="text-xs text-paper/55">{t('app.simulatedNote')}</p>

      <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Stat label={t('insights.cards.reportsToday')} value={fmtNum(c.reportsToday as number, L)} />
        <Stat label={t('insights.cards.reportsWeek')} value={fmtNum(c.reportsWeek as number, L)} />
        <Stat label={t('insights.cards.peopleHelped')} value={fmtNum(c.peopleHelped as number, L)} tone="ok" />
        <Stat label={t('insights.cards.blankets')} value={fmtNum(c.blanketsDistributed as number, L)} tone="ember" />
        <Stat label={t('insights.cards.bedsFilled')} value={fmtNum(c.bedsFilled as number, L)} />
        <Stat label={t('insights.cards.dispatch')} value={`${fmtNum(c.medianDispatchMinutes as number, L, 1)}′`} />
        <Stat label={t('insights.cards.arrival')} value={`${fmtNum(c.medianArrivalMinutes as number, L, 1)}′`} />
        <Stat label={t('insights.cards.onDuty')} value={fmtNum(c.officersOnDuty as number, L)} tone="frost" hint={t('insights.cards.openSos', { n: c.openSos ?? 0 })} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title={t('insights.charts.byHour')} table={<Table rows={d.charts.reportsByHour.map((r) => ({ [t('insights.col.hour')]: hourLabel(r.hour), [t('insights.col.reports')]: r.reports }))} />}>
          <ResponsiveContainer><LineChart data={d.charts.reportsByHour} margin={{ left: -10, right: 10 }}>
            {GRID}<XAxis dataKey="hour" tickFormatter={hourLabel} {...AXIS} /><YAxis allowDecimals={false} {...AXIS} />
            <Tooltip {...TIP} labelFormatter={(h) => hourLabel(Number(h))} cursor={{ stroke: 'rgba(255,255,255,.3)' }} />
            <Line type="monotone" dataKey="reports" name={t('insights.col.reports')} stroke={SERIES[0]} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: '#0F1B33' }} activeDot={{ r: 6 }} />
          </LineChart></ResponsiveContainer>
        </ChartCard>

        <ChartCard title={t('insights.charts.outcomes')} table={<Table rows={d.charts.outcomesByType.map((r) => ({ [t('insights.col.outcome')]: t(`outcomeType.${r.type}`, { defaultValue: r.type }), [t('insights.col.count')]: r.count }))} />}>
          <ResponsiveContainer><BarChart data={d.charts.outcomesByType.map((r) => ({ ...r, label: t(`outcomeType.${r.type}`, { defaultValue: r.type }) }))} layout="vertical" margin={{ left: 40, right: 16 }}>
            <CartesianGrid stroke="rgba(255,255,255,.07)" horizontal={false} /><XAxis type="number" allowDecimals={false} {...AXIS} /><YAxis type="category" dataKey="label" width={120} {...AXIS} />
            <Tooltip {...TIP} cursor={{ fill: 'rgba(255,255,255,.05)' }} />
            <Bar dataKey="count" name={t('insights.col.count')} fill={SERIES[0]} radius={[0, 4, 4, 0]} barSize={16} />
          </BarChart></ResponsiveContainer>
        </ChartCard>

        <ChartCard title={t('insights.charts.occupancy')} table={<Table rows={d.charts.occupancySeries} />}>
          <ResponsiveContainer><LineChart data={d.charts.occupancySeries} margin={{ left: -10, right: 10 }}>
            {GRID}<XAxis dataKey="date" tickFormatter={(v) => String(v).slice(5)} {...AXIS} /><YAxis domain={[0, 100]} unit="%" {...AXIS} />
            <Tooltip {...TIP} />
            <Legend wrapperStyle={{ color: '#F4F6FB', fontSize: 12 }} />
            {d.charts.occupancyShelters.slice(0, SERIES.length).map((name, i) => <Line key={name} type="monotone" dataKey={name} stroke={SERIES[i % SERIES.length]} strokeWidth={2} dot={false} connectNulls />)}
          </LineChart></ResponsiveContainer>
        </ChartCard>

        <ChartCard title={t('insights.charts.dispatch')} table={<Table rows={d.charts.dispatchDist.map((r) => ({ [t('insights.col.minutes')]: r.bucket, [t('insights.col.count')]: r.count }))} />}>
          <ResponsiveContainer><BarChart data={d.charts.dispatchDist} margin={{ left: -10, right: 10 }}>
            {GRID}<XAxis dataKey="bucket" {...AXIS} /><YAxis allowDecimals={false} {...AXIS} />
            <Tooltip {...TIP} cursor={{ fill: 'rgba(255,255,255,.05)' }} />
            <Bar dataKey="count" name={t('insights.col.count')} fill={SERIES[1]} radius={[4, 4, 0, 0]} barSize={28} />
          </BarChart></ResponsiveContainer>
        </ChartCard>

        <ChartCard title={t('insights.charts.temp')} table={<Table rows={d.charts.helpedVsTemp.map((r) => ({ date: r.date, '°C': r.temp, [t('insights.col.helped')]: r.helped }))} />}>
          <ResponsiveContainer><ScatterChart margin={{ left: -10, right: 10 }}>
            <CartesianGrid stroke="rgba(255,255,255,.07)" /><XAxis type="number" dataKey="temp" name="°C" unit="°C" reversed {...AXIS} /><YAxis type="number" dataKey="helped" name={t('insights.col.helped')} {...AXIS} />
            <ZAxis range={[80, 80]} />
            <Tooltip {...TIP} cursor={{ strokeDasharray: '3 3' }} />
            <Scatter data={d.charts.helpedVsTemp} fill={SERIES[0]} stroke="#0F1B33" strokeWidth={2} />
          </ScatterChart></ResponsiveContainer>
        </ChartCard>

        <ChartCard title={t('insights.charts.traffic')} table={<Table rows={d.charts.traffic} />}>
          <ResponsiveContainer><LineChart data={d.charts.traffic} margin={{ left: -10, right: 10 }}>
            {GRID}<XAxis dataKey="date" tickFormatter={(v) => String(v).slice(5)} {...AXIS} /><YAxis allowDecimals={false} {...AXIS} />
            <Tooltip {...TIP} />
            <Legend wrapperStyle={{ color: '#F4F6FB', fontSize: 12 }} />
            <Line type="monotone" dataKey="reports" name={t('insights.col.reportsDay')} stroke={SERIES[0]} strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="activeHelpers" name={t('insights.col.activeHelpers')} stroke={SERIES[1]} strokeWidth={2} dot={false} />
          </LineChart></ResponsiveContainer>
        </ChartCard>
      </div>

      <section>
        <h2 className="text-xl font-bold mb-2">{t('insights.heat')}</h2>
        <MapView className="h-96" ariaLabel={t('insights.heat')} zoom={10.8} heat={d.heat.map((h) => ({ lat: h.lat, lng: h.lng, weight: h.demand }))} />
        <p className="mt-2 text-xs text-paper/55">{t('donate.heatLegend')}</p>
      </section>
    </main>
  );
}
