import type { AppSyncResolverEvent } from 'aws-lambda';
import { createHash } from 'node:crypto';
import { db, must, listAll, ttlIn } from '../_lib/data';
import { aiEnabled, converseJson, runAgent, unsupportedNumbers, probe, MODEL_PRO, MODEL_LITE } from '../_lib/bedrock';
import { allShelters, systemState } from '../_lib/core';
import { runVerification } from '../_lib/verify';
import { parseShelterUpdate as parseRules, triageNote as triageRules, type ShelterParse } from '../../../shared/parsers';
import { allocateBlankets } from '../../../shared/recommend';
import { freeBeds } from '../../../shared/shelter-match';
import { haversineKm, DELHI_CENTER } from '../../../shared/geo';
import { NEEDS } from '../../../shared/priority';
import { needMap } from '../api/donor';

type Args = Record<string, unknown>;
const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const detectLang = (t: string) => (/[\u0900-\u097F]/.test(t) ? 'hi' : 'en');

// ───────────────────────────── language-tools: translate (cached), with honest fallback
async function translateText(a: Args) {
  const text = str(a.text, 2000);
  const target = a.target === 'hi' ? 'hi' : 'en';
  const source = detectLang(text);
  if (!text || source === target) return { ok: true, text, translated: false, sourceLanguage: source };
  if (!aiEnabled()) return { ok: true, text, translated: false, sourceLanguage: source, reason: 'ai_disabled' };
  const c = await db();
  const id = createHash('sha256').update(`${target}|${text}`).digest('hex');
  const cached = must(await c.models.LangCache.get({ id }));
  if (cached?.text) return { ok: true, text: cached.text, translated: true, sourceLanguage: source, cached: true };
  try {
    const r = await converseJson({
      system: `Translate the user's text into ${target === 'hi' ? 'natural everyday Hindi (Devanagari)' : 'plain English'}. Keep names and numbers unchanged. Return {"translation": string}.`,
      user: text,
      validate: (v): v is { translation: string } => !!v && typeof (v as { translation?: unknown }).translation === 'string',
      maxTokens: 1200,
    });
    await c.models.LangCache.create({ id, text: r.translation, ttl: ttlIn(30 * 86400) });
    const postId = str(a.postId, 80);
    if (postId) await c.models.Post.update({ id: postId, textTranslated: r.translation, translatedTo: target });
    return { ok: true, text: r.translation, translated: true, sourceLanguage: source };
  } catch (e) {
    console.warn('translate failed', (e as Error).message);
    return { ok: true, text, translated: false, sourceLanguage: source, reason: 'ai_unavailable' };
  }
}

// ───────────────────────────── Shelter Update Agent
async function parseShelterUpdate(a: Args) {
  const text = str(a.text, 500);
  const rules = parseRules(text);
  if (!aiEnabled()) return { ok: true, parsed: rules, source: 'rules' };
  try {
    const r = await converseJson<ShelterParse>({
      system:
        'You parse night-shelter manager updates written in Hindi, Hinglish or English (e.g. "aaj 12 bistar khali hain, 30 kambal bache"). ' +
        'Return {"bedsOccupied":number|null,"bedsFree":number|null,"blanketsInStock":number|null,"markFull":boolean,"note":string}. Only use numbers present in the text.',
      user: text,
      validate: (v): v is ShelterParse => !!v && typeof v === 'object',
      maxTokens: 200,
    });
    const nums = (text.replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d))).match(/\d+/g) ?? []).map(Number);
    const okNum = (n: unknown) => n == null || (typeof n === 'number' && nums.includes(n));
    if (![r.bedsOccupied, r.bedsFree, r.blanketsInStock].every(okNum)) return { ok: true, parsed: rules, source: 'rules' };
    const clean = (n: unknown) => (typeof n === 'number' ? n : undefined);
    return { ok: true, parsed: { bedsOccupied: clean(r.bedsOccupied), bedsFree: clean(r.bedsFree), blanketsInStock: clean(r.blanketsInStock), markFull: !!r.markFull, note: text }, source: 'ai' };
  } catch {
    return { ok: true, parsed: rules, source: 'rules' };
  }
}

// ───────────────────────────── Report Triage Assistant (suggests; user confirms)
async function triageNote(a: Args) {
  const text = str(a.text, 500);
  const rules = triageRules(text);
  if (!aiEnabled() || rules.notResponding) return { ok: true, ...rules, source: 'rules' };
  try {
    const r = await converseJson<{ needs: string[]; notResponding: boolean; peopleCount?: number | null }>({
      system:
        `Read a citizen's note about someone sleeping in the cold in Delhi (English/Hindi/Hinglish). Suggest needs from ${JSON.stringify(NEEDS)}. ` +
        'notResponding=true if the person may be unconscious, not moving or not breathing. Return {"needs":[...],"notResponding":boolean,"peopleCount":number|null}.',
      user: text,
      validate: (v): v is { needs: string[]; notResponding: boolean } => !!v && Array.isArray((v as { needs?: unknown }).needs),
      maxTokens: 150,
    });
    const needs = [...new Set([...rules.needs, ...r.needs.filter((n) => (NEEDS as readonly string[]).includes(n))])];
    return { ok: true, needs, notResponding: rules.notResponding || !!r.notResponding, peopleCount: rules.peopleCount ?? r.peopleCount ?? undefined, source: 'ai' };
  } catch {
    return { ok: true, ...rules, source: 'rules' };
  }
}

// ───────────────────────────── Drive Planner Agent
async function forecastMin(date?: string): Promise<number | null> {
  try {
    const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=28.6139&longitude=77.2090&daily=temperature_2m_min&timezone=Asia%2FKolkata&forecast_days=16');
    const j = (await r.json()) as { daily?: { time: string[]; temperature_2m_min: number[] } };
    const i = date ? j.daily?.time.indexOf(date) ?? -1 : 0;
    return i >= 0 ? j.daily?.temperature_2m_min[i] ?? null : null;
  } catch {
    return null;
  }
}

interface Alloc { zone?: string; name: string; shelterId?: string; blankets: number; reasonEn: string; reasonHi: string }

async function planDrive(a: Args) {
  const quantity = Math.max(1, Math.min(100000, Math.round(Number(a.quantity) || 0)));
  const date = str(a.date, 10) || new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const area = str(a.area, 80).toLowerCase();
  const need = await needMap();
  const c = await db();
  const drives = (await listAll((nextToken) => c.models.DriveEvent.list({ filter: { date: { ge: new Date().toISOString().slice(0, 10) } }, nextToken, limit: 200 })))
    .map((d) => ({ title: d.title, date: d.date, zones: d.zoneNames, blanketsPlanned: d.blanketsPlanned }));
  const temp = await forecastMin(date);

  // Deterministic allocation (always computed; also the fallback).
  const prefer = (name: string) => (area && name.toLowerCase().includes(area) ? 1.5 : 1);
  const targets = [
    ...need.cells.slice(0, 6).map((z) => ({ id: `z:${z.zone}`, weight: (z.demand || 0.5) * prefer(z.name), name: z.name, zone: z.zone })),
    ...need.lowStock.slice(0, 4).map((s) => ({ id: `s:${s.id}`, weight: Math.max(1, 40 - s.blanketsInStock) * 0.5 * prefer(s.area ?? s.nameEn), name: s.nameEn, shelterId: s.id })),
  ];
  const split = allocateBlankets(quantity, targets);
  const rules: Alloc[] = targets.filter((t) => split[t.id]).map((t) => ({
    zone: 'zone' in t ? t.zone : undefined, shelterId: 'shelterId' in t ? t.shelterId : undefined, name: t.name, blankets: split[t.id],
    reasonEn: 'zone' in t ? 'Unmet demand in the last 4 weeks' : 'Shelter low on blankets',
    reasonHi: 'zone' in t ? 'पिछले 4 हफ़्तों में ज़रूरत पूरी नहीं हुई' : 'रैन बसेरे में कंबल कम',
  }));
  const basePlan = {
    date, quantity, forecastMinC: temp, timeWindow: temp !== null && temp < 8 ? '20:00–23:30' : '21:00–23:00',
    officersNeeded: Math.max(1, Math.ceil(quantity / 40)), allocations: rules, upcomingDrives: drives.slice(0, 5),
    noteEn: 'All distribution goes through verified NGO officers or shelters — donors never see individual locations.',
    noteHi: 'सारा वितरण सत्यापित NGO कार्यकर्ताओं या रैन बसेरों के ज़रिए होता है — दानदाताओं को किसी की सटीक जगह नहीं दिखाई जाती।',
  };
  if (!aiEnabled()) return { ok: true, plan: basePlan, source: 'rules' };

  try {
    const tools = [
      { spec: { toolSpec: { name: 'getNeedZones', description: 'Anonymised geohash5 zones with unmet demand', inputSchema: { json: { type: 'object', properties: {} } } } }, run: async () => need.cells.slice(0, 10) },
      { spec: { toolSpec: { name: 'getShelterStock', description: 'Shelters low on blankets', inputSchema: { json: { type: 'object', properties: {} } } } }, run: async () => need.lowStock },
      { spec: { toolSpec: { name: 'getUpcomingDrives', description: 'Other planned drives', inputSchema: { json: { type: 'object', properties: {} } } } }, run: async () => drives },
      { spec: { toolSpec: { name: 'getForecast', description: 'Forecast minimum temperature for the drive date', inputSchema: { json: { type: 'object', properties: {} } } } }, run: async () => ({ date, minTempC: temp }) },
      { spec: { toolSpec: { name: 'getRuleBasedSplit', description: 'Proportional split of the blankets by demand', inputSchema: { json: { type: 'object', properties: {} } } } }, run: async () => rules },
    ];
    const out = await runAgent({
      model: MODEL_PRO(),
      system:
        'You plan blanket drives for donors in Delhi. Use the tools. Never reveal or invent individual locations. ' +
        `The allocations must sum exactly to ${quantity}. Reply with JSON {"allocations":[{"zone"?:string,"shelterId"?:string,"name":string,"blankets":number,"reasonEn":string,"reasonHi":string}],"timeWindow":string,"officersNeeded":number}.`,
      prompt: `Donor has ${quantity} blankets for ${date}. Area preference: ${area || 'none'}.`,
      tools: tools as never,
    });
    const plan = JSON.parse(out.text.slice(out.text.indexOf('{'), out.text.lastIndexOf('}') + 1)) as { allocations: Alloc[]; timeWindow: string; officersNeeded: number };
    const sum = plan.allocations.reduce((s, x) => s + (x.blankets || 0), 0);
    if (sum !== quantity || unsupportedNumbers(JSON.stringify(plan.allocations.map((x) => x.reasonEn)), [...out.toolResults, quantity]).length) {
      return { ok: true, plan: basePlan, source: 'rules', note: 'ai_output_rejected' };
    }
    return { ok: true, plan: { ...basePlan, ...plan }, source: 'ai' };
  } catch (e) {
    console.warn('drive planner agent failed', (e as Error).message);
    return { ok: true, plan: basePlan, source: 'rules' };
  }
}

// ───────────────────────────── WarmRoute Helper (bilingual help chat)
async function nearestOpenShelters(lat: number, lng: number, n = 3) {
  const shelters = await allShelters();
  return shelters
    .filter((s) => s.openTonight && freeBeds(s) > 0)
    .map((s) => ({ nameEn: s.nameEn, nameHi: s.nameHi, area: s.area, free: freeBeds(s), km: Math.round(haversineKm(lat, lng, s.lat, s.lng) * 10) / 10, lat: s.lat, lng: s.lng }))
    .sort((a, b) => a.km - b.km)
    .slice(0, n);
}

const FAQ: { keys: RegExp; en: string; hi: string }[] = [
  { keys: /(112|emergency|injur|unconscious|behosh|ghayal|आपात|बेहोश|घायल|ambulance|102)/i,
    en: 'If someone is injured, unconscious or not responding, call 112 now (102 for an ambulance). WarmRoute does not replace emergency services.',
    hi: 'अगर कोई घायल है, बेहोश है या जवाब नहीं दे रहा, तो अभी 112 पर फ़ोन करें (एम्बुलेंस के लिए 102)। वॉर्मरूट आपातकालीन सेवा की जगह नहीं है।' },
  { keys: /(angithi|anghiti|coal|koyla|heater|geyser|gas|carbon|dhuan|smoke|अंगीठी|कोयला|हीटर|गीज़र|धुआँ)/i,
    en: 'Never sleep with an angithi, coal fire or gas heater burning in a closed room — it releases carbon monoxide, which has no smell and can kill. Keep a window open, put the fire out before sleeping, and keep gas geysers outside the bathroom. Headache, dizziness or vomiting near a fire = get fresh air and call 112.',
    hi: 'बंद कमरे में अंगीठी, कोयले की आग या गैस हीटर जलाकर कभी न सोएँ — इससे कार्बन मोनोऑक्साइड बनती है, जिसकी कोई गंध नहीं होती और जो जान ले सकती है। खिड़की खुली रखें, सोने से पहले आग बुझाएँ, और गैस गीज़र बाथरूम के बाहर लगाएँ। आग के पास सिरदर्द, चक्कर या उल्टी हो तो तुरंत खुली हवा में जाएँ और 112 पर फ़ोन करें।' },
  { keys: /(report|kaise|how do i|someone in the cold|dekha|ख़बर|रिपोर्ट|kisi ko)/i,
    en: 'Tap "Report someone in the cold" on the home screen, allow location (or drop a pin), choose how many people and what they need, and send. The nearest verified NGO officer gets a 60-second offer. You will see them on the map and get a 4-digit code to share when they arrive.',
    hi: 'होम स्क्रीन पर "ठंड में किसी को देखा? ख़बर दें" दबाएँ, लोकेशन की इजाज़त दें (या नक्शे पर पिन लगाएँ), कितने लोग हैं और क्या चाहिए चुनें, और भेजें। सबसे पास के सत्यापित NGO कार्यकर्ता को 60 सेकंड का अनुरोध जाता है। आप उन्हें नक्शे पर देखेंगे और पहुँचने पर बताने के लिए 4 अंकों का कोड मिलेगा।' },
  { keys: /(cold|thand|hypotherm|frost|shiver|kaanp|ठंड|कांप|सर्दी)/i,
    en: 'Cold-wave tips: wear layers and cover head, hands and feet; stay dry; drink warm fluids; avoid alcohol (it makes you lose heat faster). Signs of hypothermia — shivering that stops, confusion, slurred speech, very cold skin — mean call 112.',
    hi: 'शीत लहर में: कई परतों में कपड़े पहनें, सिर, हाथ और पैर ढकें; सूखे रहें; गरम पेय पिएँ; शराब से बचें (इससे शरीर की गर्मी जल्दी जाती है)। अगर कंपकंपी रुक जाए, उलझन हो, ज़बान लड़खड़ाए या त्वचा बहुत ठंडी हो — 112 पर फ़ोन करें।' },
  { keys: /(officer|volunteer|join|ngo|karyakarta|कार्यकर्ता|स्वयंसेवक)/i,
    en: 'NGO officers apply from the onboarding screen with their NGO Darpan ID, NGO ID card, an authorization letter and a selfie. An admin reviews every application — AI never approves anyone.',
    hi: 'NGO कार्यकर्ता ऑनबोर्डिंग स्क्रीन से अपनी NGO दर्पण ID, NGO पहचान पत्र, अधिकार-पत्र और सेल्फ़ी के साथ आवेदन करते हैं। हर आवेदन एडमिन देखते हैं — AI कभी किसी को मंज़ूरी नहीं देता।' },
  { keys: /(donat|blanket|kambal|daan|दान|कंबल)/i,
    en: 'Donors open the Donate section to see zones and shelters that need blankets, plan a drive, and print QR stickers for each batch. Every blanket handed out is scanned, so you can follow its journey.',
    hi: 'दानदाता "दान करें" में जाकर देख सकते हैं कि किन इलाक़ों और रैन बसेरों में कंबल चाहिए, ड्राइव की योजना बना सकते हैं, और हर बैच के लिए QR स्टिकर छाप सकते हैं। हर बाँटा गया कंबल स्कैन होता है, ताकि आप उसका सफ़र देख सकें।' },
  { keys: /(trust|point|star|score|bharosa|भरोसा|अंक|तारा)/i,
    en: 'Everyone starts with a trust score of 60. Verified reports add 5; a report where no one is found never counts against you; a report marked false removes 15. Warmth Points come only from verified help and grow on colder nights.',
    hi: 'हर किसी का भरोसा अंक 60 से शुरू होता है। सही रिपोर्ट पर 5 अंक जुड़ते हैं; जहाँ कोई न मिले, उस रिपोर्ट का कोई नुकसान नहीं; ग़लत बताई गई रिपोर्ट पर 15 कम होते हैं। वॉर्मथ अंक सिर्फ़ पुष्टि हुई मदद पर मिलते हैं और ठंडी रातों में ज़्यादा मिलते हैं।' },
];

async function helperChat(a: Args) {
  const messages = (Array.isArray(a.messages) ? a.messages : typeof a.messages === 'string' ? JSON.parse(a.messages) : []) as { role: string; text: string }[];
  const last = [...messages].reverse().find((m) => m.role === 'user')?.text?.slice(0, 600) ?? '';
  const lang = a.lang === 'hi' ? 'hi' : 'en';
  const lat = typeof a.lat === 'number' ? a.lat : DELHI_CENTER.lat;
  const lng = typeof a.lng === 'number' ? a.lng : DELHI_CENTER.lng;
  const wantsShelter = /(shelter|basera|bed|bistar|sona|sleep|रैन|बसेरा|बिस्तर|सोने)/i.test(last);

  if (aiEnabled()) {
    try {
      const out = await runAgent({
        model: MODEL_LITE(),
        system:
          `You are WarmRoute Helper for Delhi. Answer in ${lang === 'hi' ? 'simple everyday Hindi' : 'simple English'} in at most 5 sentences. ` +
          'Topics: how to use the WarmRoute app, Delhi cold-wave safety, angithi/gas-geyser carbon monoxide safety. Never give medical diagnosis; for emergencies always say call 112. ' +
          'Use the nearestShelter tool for shelter questions.',
        prompt: last,
        tools: [{
          spec: { toolSpec: { name: 'nearestShelter', description: 'Nearest open shelters with free beds', inputSchema: { json: { type: 'object', properties: {} } } } },
          run: async () => nearestOpenShelters(lat, lng),
        }] as never,
        maxTokens: 500,
      });
      if (out.text && unsupportedNumbers(out.text, [...out.toolResults, 112, 102, 1098, 181]).length === 0) return { ok: true, reply: out.text, source: 'ai' };
    } catch (e) {
      console.warn('helper agent failed', (e as Error).message);
    }
  }
  if (wantsShelter) {
    const near = await nearestOpenShelters(lat, lng);
    const lines = near.map((s) => (lang === 'hi' ? `• ${s.nameHi} (${s.area}) — ${s.free} खाली बिस्तर, ${s.km} किमी` : `• ${s.nameEn} (${s.area}) — ${s.free} free beds, ${s.km} km`));
    return {
      ok: true, source: 'rules', shelters: near,
      reply: near.length
        ? `${lang === 'hi' ? 'अभी पास के खुले रैन बसेरे:' : 'Open shelters near you right now:'}\n${lines.join('\n')}\n${lang === 'hi' ? 'पूरा नक्शा "रैन बसेरे लाइव" में देखें।' : 'See the full map under "Live shelters".'}`
        : lang === 'hi' ? 'अभी पास में कोई खाली बिस्तर नहीं दिख रहा। ठंड में किसी को देखें तो ख़बर दें — कार्यकर्ता मदद करेंगे।' : 'No free beds showing nearby right now. If you see someone in the cold, report them and an officer will help.',
    };
  }
  const hit = FAQ.find((f) => f.keys.test(last));
  if (hit) return { ok: true, reply: lang === 'hi' ? hit.hi : hit.en, source: 'rules' };
  return {
    ok: true, source: 'rules',
    reply: lang === 'hi'
      ? 'मैं इनमें मदद कर सकता हूँ: किसी को ठंड में देखें तो ख़बर कैसे दें, पास के रैन बसेरे, शीत लहर से बचाव, अंगीठी/गैस से जुड़ी सावधानियाँ, कार्यकर्ता बनना या कंबल दान करना। आपातकाल में 112 पर फ़ोन करें।'
      : 'I can help with: reporting someone in the cold, nearby shelters, cold-wave safety, angithi and gas-heater safety, becoming an officer, or donating blankets. In an emergency, call 112.',
  };
}

// ───────────────────────────── Router
const routes: Record<string, (a: Args) => Promise<unknown>> = {
  translateText, parseShelterUpdate, triageNote, planDrive, helperChat,
  aiStatus: async () => ({ ok: true, aiEnabled: aiEnabled(), modelLite: MODEL_LITE(), modelPro: MODEL_PRO(), ...(await probe()), state: await systemState() }),
  verifyApplication: async (a) => ({ ok: true, ...(await runVerification(str(a.applicationId, 80))) }),
};

export const handler = async (event: AppSyncResolverEvent<Args>) => {
  const field = (event as unknown as { fieldName?: string }).fieldName ?? event.info?.fieldName ?? '';
  const fn = routes[field];
  if (!fn) throw new Error(`Unknown field ${field}`);
  try {
    return await fn(event.arguments ?? {});
  } catch (e) {
    console.error(field, e);
    return { ok: false, error: 'server_error' };
  }
};
