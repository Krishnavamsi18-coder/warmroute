import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { db, must, listAll, nowIso } from '../_lib/data';
import { s3, bucketName, escapeHtml } from '../_lib/aws';
import { aiEnabled, runAgent, unsupportedNumbers, MODEL_PRO } from '../_lib/bedrock';
import { allShelters } from '../_lib/core';
import { recommendations, type ZoneDemand } from '../../../shared/recommend';
import { themeCounts } from '../../../shared/parsers';
import { freeBeds } from '../../../shared/shelter-match';
import { geohashCenter, haversineKm } from '../../../shared/geo';

const median = (xs: number[]) => {
  const v = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return Math.round((v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2) * 10) / 10;
};

async function computeStats() {
  const c = await db();
  const end = new Date();
  const start = new Date(end.getTime() - 7 * 86_400_000);
  const inWeek = (iso?: string | null) => !!iso && new Date(iso) >= start && new Date(iso) <= end;
  const outcomes = (await listAll((nextToken) => c.models.Outcome.list({ nextToken, limit: 1000 }))).filter((o) => inWeek(o.createdAt));
  const feedback = (await listAll((nextToken) => c.models.Feedback.list({ nextToken, limit: 1000 }))).filter((f) => inWeek(f.createdAt));
  const shelters = await allShelters();
  const resolved = outcomes.filter((o) => o.status === 'RESOLVED');

  const byOutcome: Record<string, number> = {};
  outcomes.forEach((o) => (o.actionTaken ?? []).forEach((a) => { if (a) byOutcome[a] = (byOutcome[a] ?? 0) + (o.peopleCount ?? 1); }));
  ['NOT_FOUND', 'FALSE_REPORT'].forEach((s) => { const n = outcomes.filter((o) => o.status === s).length; if (n) byOutcome[s.toLowerCase()] = n; });

  const nameFor = (zone: string) => {
    const ctr = geohashCenter(zone);
    let best = { name: zone, km: Infinity };
    shelters.forEach((s) => { const km = haversineKm(ctr.lat, ctr.lng, s.lat, s.lng); if (km < best.km) best = { name: s.area ?? s.nameEn, km }; });
    return best.km <= 6 ? best.name : `zone ${zone}`;
  };
  const zones = new Map<string, ZoneDemand & { nightsSet: Set<string>; blankets: number; noBlanket: number }>();
  outcomes.forEach((o) => {
    const z = o.geohash6.slice(0, 5);
    const e = zones.get(z) ?? { zone: z, name: nameFor(z), unmetNights: 0, unmetPeople: 0, lowStockShelters: 0, demand: 0, nightsSet: new Set(), blankets: 0, noBlanket: 0 };
    if (o.unmetBed) { e.unmetPeople += o.peopleCount ?? 1; e.nightsSet.add((o.createdAt ?? '').slice(0, 10)); }
    e.blankets += o.blanketsGiven ?? 0;
    if ((o.needs ?? []).includes('no_blanket')) e.noBlanket += o.peopleCount ?? 1;
    zones.set(z, e);
  });
  const zoneList = [...zones.values()].map((z) => ({ ...z, unmetNights: z.nightsSet.size, demand: z.unmetPeople }));
  const hotspots = zoneList.filter((z) => z.unmetPeople > 0).sort((a, b) => b.unmetPeople - a.unmetPeople).slice(0, 5)
    .map((z) => ({ zone: z.zone, name: z.name, unmetPeople: z.unmetPeople, unmetNights: z.unmetNights }));
  const blanketZones = zoneList.filter((z) => z.blankets || z.noBlanket).sort((a, b) => b.noBlanket - a.noBlanket).slice(0, 6)
    .map((z) => ({ name: z.name, given: z.blankets, peopleWithoutBlanket: z.noBlanket }));

  const shelterQuality = shelters
    .map((s) => {
      const fb = feedback.filter((f) => f.subjectId === s.id);
      const themes = themeCounts(fb.map((f) => f.comment ?? '').filter(Boolean));
      const top = Object.entries(themes).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k);
      return { id: s.id, nameEn: s.nameEn, nameHi: s.nameHi, sanitation: s.ratingSanitation ?? null, safety: s.ratingSafety ?? null, quality: s.qualityScore ?? 3.5, blanketsInStock: s.blanketsInStock, topThemes: top, feedback: fb.length };
    })
    .sort((a, b) => Math.min(a.sanitation ?? 5, a.safety ?? 5) - Math.min(b.sanitation ?? 5, b.safety ?? 5));

  const temps = outcomes.map((o) => o.nightMinTempC).filter((t): t is number => typeof t === 'number');
  return {
    weekStart: start.toISOString().slice(0, 10),
    weekEnd: end.toISOString().slice(0, 10),
    reports: outcomes.length,
    peopleHelped: resolved.reduce((a, o) => a + (o.peopleCount ?? 1), 0),
    byOutcome,
    medianDispatchMinutes: median(outcomes.map((o) => o.minutesToDispatch ?? NaN)),
    medianArrivalMinutes: median(outcomes.map((o) => o.minutesToArrival ?? NaN)),
    blanketsGiven: outcomes.reduce((a, o) => a + (o.blanketsGiven ?? 0), 0),
    hotspots,
    blanketZones,
    lowestShelters: shelterQuality.slice(0, 3),
    feedbackCount: feedback.length,
    coldestNightC: temps.length ? Math.min(...temps) : null,
    bedsFreeNow: shelters.filter((s) => s.openTonight).reduce((a, s) => a + freeBeds(s), 0),
    blanketStockNow: shelters.reduce((a, s) => a + s.blanketsInStock, 0),
    recommendations: recommendations({ zones: zoneList, shelters: shelterQuality.map((s) => ({ id: s.id, nameEn: s.nameEn, nameHi: s.nameHi, sanitation: s.sanitation, safety: s.safety, blanketsInStock: s.blanketsInStock })), minTempC: temps.length ? Math.min(...temps) : null }).slice(0, 6),
    simulated: true,
  };
}
type Stats = Awaited<ReturnType<typeof computeStats>>;

const OUTCOME_LABEL: Record<string, [string, string]> = {
  blanket_given: ['Blanket given', 'कंबल दिया'], guided_to_shelter: ['Guided to a shelter', 'रैन बसेरे तक पहुँचाया'], transported_to_shelter: ['Taken to a shelter', 'रैन बसेरे ले जाया गया'],
  referred_112: ['Referred to 112', '112 को भेजा'], none: ['Respected their wish / no action', 'उनकी मर्ज़ी का सम्मान / कोई कार्रवाई नहीं'], not_found: ['Not found', 'नहीं मिले'], false_report: ['False report', 'ग़लत रिपोर्ट'],
};
const THEME: Record<string, [string, string]> = { sanitation: ['sanitation', 'सफ़ाई'], safety: ['safety', 'सुरक्षा'], food: ['food', 'खाना'], staff: ['staff', 'स्टाफ़'], cold: ['cold', 'ठंड'], water: ['water', 'पानी'] };

/** Templated EN/HI report text (deterministic fallback, and the structure the agent fills). */
function sections(s: Stats, lang: 'en' | 'hi') {
  const L = (en: string, hi: string) => (lang === 'en' ? en : hi);
  const num = (n: number | null | undefined, unit = '') => (n === null || n === undefined ? '—' : `${n}${unit}`);
  return [
    {
      title: L('Summary', 'सार'),
      lines: [
        L(`${s.peopleHelped} people helped from ${s.reports} reports between ${s.weekStart} and ${s.weekEnd}.`, `${s.weekStart} से ${s.weekEnd} के बीच ${s.reports} रिपोर्ट से ${s.peopleHelped} लोगों की मदद हुई।`),
        L(`Median time to dispatch: ${num(s.medianDispatchMinutes, ' min')}. Median time to arrival: ${num(s.medianArrivalMinutes, ' min')}.`, `भेजने में औसत (मीडियन) समय: ${num(s.medianDispatchMinutes, ' मिनट')}। पहुँचने में: ${num(s.medianArrivalMinutes, ' मिनट')}।`),
        L(`${s.blanketsGiven} blankets handed out. Coldest night: ${num(s.coldestNightC, ' °C')}.`, `${s.blanketsGiven} कंबल बाँटे गए। सबसे ठंडी रात: ${num(s.coldestNightC, ' °C')}।`),
      ],
    },
    {
      title: L('People helped, by outcome', 'नतीजे के हिसाब से मदद'),
      lines: Object.entries(s.byOutcome).map(([k, v]) => `${(OUTCOME_LABEL[k] ?? [k, k])[lang === 'en' ? 0 : 1]}: ${v}`),
    },
    {
      title: L('Unmet demand hotspots (no free bed within 30 min)', 'जहाँ ज़रूरत पूरी नहीं हुई (30 मिनट में कोई खाली बिस्तर नहीं)'),
      lines: s.hotspots.length
        ? s.hotspots.map((h) => L(`${h.name}: ${h.unmetPeople} people on ${h.unmetNights} night(s)`, `${h.name}: ${h.unmetNights} रातों में ${h.unmetPeople} लोग`))
        : [L('No unmet-bed cases this week.', 'इस हफ़्ते बिस्तर न मिलने का कोई मामला नहीं।')],
    },
    {
      title: L('Shelters needing attention', 'जिन रैन बसेरों पर ध्यान चाहिए'),
      lines: s.lowestShelters.map((x) => {
        const th = x.topThemes.map((t) => (THEME[t] ?? [t, t])[lang === 'en' ? 0 : 1]).join(', ') || '—';
        return L(`${x.nameEn}: sanitation ${num(x.sanitation)}/5, safety ${num(x.safety)}/5; top complaints: ${th}`, `${x.nameHi}: सफ़ाई ${num(x.sanitation)}/5, सुरक्षा ${num(x.safety)}/5; मुख्य शिकायतें: ${th}`);
      }),
    },
    {
      title: L('Blanket supply vs demand by zone', 'इलाक़ेवार कंबल: आपूर्ति बनाम ज़रूरत'),
      lines: [
        L(`Shelter stock now: ${s.blanketStockNow}. Free beds now: ${s.bedsFreeNow}.`, `अभी रैन बसेरों में कंबल: ${s.blanketStockNow}। अभी खाली बिस्तर: ${s.bedsFreeNow}।`),
        ...s.blanketZones.map((z) => L(`${z.name}: ${z.given} given; ${z.peopleWithoutBlanket} people reported without a blanket`, `${z.name}: ${z.given} दिए; ${z.peopleWithoutBlanket} लोग बिना कंबल मिले`)),
      ],
    },
    {
      title: L('Recommendations', 'सुझाव'),
      lines: s.recommendations.length ? s.recommendations.map((r) => (lang === 'en' ? r.textEn : r.textHi)) : [L('No changes recommended this week.', 'इस हफ़्ते कोई बदलाव ज़रूरी नहीं।')],
    },
  ];
}

function toHtml(s: Stats, lang: 'en' | 'hi', narrative?: string) {
  const secs = sections(s, lang);
  const title = lang === 'en' ? 'WarmRoute weekly report — Delhi' : 'वॉर्मरूट साप्ताहिक रिपोर्ट — दिल्ली';
  return `<article lang="${lang}"><h1>${title}</h1><p><em>${s.weekStart} → ${s.weekEnd} · ${lang === 'en' ? 'Simulated data' : 'नमूना डेटा'}</em></p>${
    narrative ? `<p>${escapeHtml(narrative)}</p>` : ''
  }${secs.map((x) => `<section><h2>${x.title}</h2><ul>${x.lines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul></section>`).join('')}</article>`;
}

const winAnsi = (t: string) => t.replace(/[–—]/g, '-').replace(/[→]/g, '->').replace(/[^\x20-\x7E°]/g, '');

async function toPdf(s: Stats, narrative?: string) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([595, 842]);
  let y = 790;
  const margin = 50;
  const width = 595 - margin * 2;
  const write = (text: string, size: number, f = font, color = rgb(0.1, 0.12, 0.18)) => {
    const words = winAnsi(text).split(' ');
    let line = '';
    const flush = () => {
      if (y < 60) { page = doc.addPage([595, 842]); y = 790; }
      page.drawText(line, { x: margin, y, size, font: f, color });
      y -= size + 5;
      line = '';
    };
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (f.widthOfTextAtSize(next, size) > width) flush(), (line = w);
      else line = next;
    }
    if (line) flush();
  };
  page.drawRectangle({ x: 0, y: 812, width: 595, height: 30, color: rgb(0.043, 0.078, 0.149) });
  page.drawText('WarmRoute', { x: margin, y: 822, size: 13, font: bold, color: rgb(0.96, 0.62, 0.04) });
  write('Weekly report to the Government of NCT of Delhi', 18, bold);
  write(`${s.weekStart} to ${s.weekEnd}  |  Simulated data (hackathon demo)`, 10, font, rgb(0.4, 0.4, 0.45));
  y -= 6;
  if (narrative) { write(narrative, 11); y -= 4; }
  for (const sec of sections(s, 'en')) {
    y -= 6;
    write(sec.title, 13, bold, rgb(0.86, 0.38, 0.05));
    for (const l of sec.lines) write(`- ${l}`, 11);
  }
  y -= 10;
  write('Exact locations are never stored beyond 72 hours; zones are geohash cells. Life-relevant decisions are made by deterministic code or people, not AI.', 9, font, rgb(0.4, 0.4, 0.45));
  return doc.save();
}

/** Policy Report Agent (Bedrock, behind AI_ENABLED): a short narrative that may only use numbers from the tools. */
async function narrative(s: Stats): Promise<{ en?: string; hi?: string; source: string }> {
  if (!aiEnabled()) return { source: 'template' };
  const tool = (name: string, description: string, data: unknown) => ({
    spec: { toolSpec: { name, description, inputSchema: { json: { type: 'object', properties: {} } } } }, run: async () => data,
  });
  const tools = [
    tool('getWeeklyStats', 'Helped, outcomes, medians', { reports: s.reports, peopleHelped: s.peopleHelped, byOutcome: s.byOutcome, medianDispatchMinutes: s.medianDispatchMinutes, medianArrivalMinutes: s.medianArrivalMinutes }),
    tool('getUnmetDemandClusters', 'Zones with no free bed within 30 min', s.hotspots),
    tool('getShelterQuality', 'Lowest-rated shelters', s.lowestShelters),
    tool('getBlanketSupply', 'Blanket supply and demand by zone', { stock: s.blanketStockNow, zones: s.blanketZones, given: s.blanketsGiven }),
    tool('getFeedbackThemes', 'Top complaint themes', s.lowestShelters.map((x) => ({ shelter: x.nameEn, themes: x.topThemes }))),
    tool('getWeatherSummary', 'Coldest night', { coldestNightC: s.coldestNightC }),
  ];
  try {
    const out = await runAgent({
      model: MODEL_PRO(),
      system: 'You write a 4-sentence executive summary for Delhi government officials about homeless winter outreach. Call the tools first. Reply as JSON {"en": string, "hi": string} with natural everyday Hindi.',
      prompt: 'Write this week\'s summary.',
      tools: tools as never,
    });
    const j = JSON.parse(out.text.slice(out.text.indexOf('{'), out.text.lastIndexOf('}') + 1)) as { en: string; hi: string };
    if (unsupportedNumbers(`${j.en} ${j.hi}`, [...out.toolResults, s]).length) return { source: 'template', };
    return { en: j.en, hi: j.hi, source: 'ai' };
  } catch (e) {
    console.warn('policy agent failed; using template', (e as Error).message);
    return { source: 'template' };
  }
}

async function emailReport(to: string[], s: Stats, html: string, pdf: Uint8Array, fileName: string) {
  const from = process.env.SES_FROM_EMAIL;
  if (!from || !to.length) return 'skipped';
  const boundary = `wr-${Date.now()}`;
  const raw = [
    `From: WarmRoute <${from}>`, `To: ${to.join(', ')}`, `Subject: WarmRoute weekly report ${s.weekStart} to ${s.weekEnd}`, 'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`, '', `--${boundary}`, 'Content-Type: text/html; charset=UTF-8', '',
    `${html}<p>The English PDF is attached. The Hindi version and the archive are in the WarmRoute Authority portal.</p>`, '',
    `--${boundary}`, `Content-Type: application/pdf; name="${fileName}"`, 'Content-Transfer-Encoding: base64', `Content-Disposition: attachment; filename="${fileName}"`, '',
    Buffer.from(pdf).toString('base64').replace(/(.{76})/g, '$1\r\n'), `--${boundary}--`,
  ].join('\r\n');
  try {
    await new SESv2Client({ region: 'us-east-1' }).send(new SendEmailCommand({ Content: { Raw: { Data: Buffer.from(raw) } } }));
    return 'sent';
  } catch (e) {
    console.warn('SES weekly report failed', (e as Error).message);
    return `failed:${(e as Error).name}`;
  }
}

export const handler = async (event: { fieldName?: string; info?: { fieldName?: string }; identity?: { sub?: string } }) => {
  try {
    const c = await db();
    const s = await computeStats();
    const n = await narrative(s);
    const htmlEn = toHtml(s, 'en', n.en);
    const htmlHi = toHtml(s, 'hi', n.hi);
    const pdf = await toPdf(s, n.en);
    const fileName = `warmroute-weekly-${s.weekStart}.pdf`;
    const pdfKey = `reports/${s.weekStart}-${Date.now()}.pdf`;
    await s3.send(new PutObjectCommand({ Bucket: bucketName(), Key: pdfKey, Body: pdf, ContentType: 'application/pdf' }));
    const to = (process.env.AUTHORITY_REPORT_EMAILS ?? '').split(',').map((x) => x.trim()).filter(Boolean);
    const emailStatus = await emailReport(to, s, htmlEn, pdf, fileName);
    const rec = must(
      await c.models.WeeklyReport.create({
        weekStart: s.weekStart, pdfKey, htmlEn, htmlHi, stats: JSON.stringify({ ...s, narrativeSource: n.source }), sentTo: to, emailStatus,
        generatedBy: event?.fieldName ?? event?.info?.fieldName ? (event.identity?.sub ?? 'user') : 'schedule', createdAt: nowIso(),
      }),
    );
    return { ok: true, reportId: rec!.id, emailStatus, narrativeSource: n.source };
  } catch (e) {
    console.error('weekly report', e);
    return { ok: false, error: 'server_error' };
  }
};
