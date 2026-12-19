import { db, listAll, must, nowIso } from '../_lib/data';
import { notify, systemState } from '../_lib/core';

const URL = 'https://api.open-meteo.com/v1/forecast?latitude=28.6139&longitude=77.2090&daily=temperature_2m_min&timezone=Asia%2FKolkata&forecast_days=1';
const COLD_THRESHOLD_C = 10;

/** Daily 18:00 IST: tonight's minimum from Open-Meteo → cold-night mode, officer + manager nudges. */
export const handler = async () => {
  const c = await db();
  const state = await systemState();
  let min: number | null = null;
  try {
    const r = await fetch(URL);
    const j = (await r.json()) as { daily?: { temperature_2m_min?: number[] } };
    min = j.daily?.temperature_2m_min?.[0] ?? null;
  } catch (e) {
    console.error('open-meteo failed', e);
  }
  if (min === null) return { ok: false, error: 'weather_unavailable', kept: state.nightMinTempC };
  const cold = min < COLD_THRESHOLD_C;
  must(await c.models.SystemState.update({ id: 'state', nightMinTempC: min, coldNightMode: cold, checkedAt: nowIso(), quoteOfTheDayId: Math.floor(Date.now() / 86_400_000) % 40 }));
  if (!cold) return { ok: true, min, cold };

  const t = Math.round(min);
  const officers = await listAll((nextToken) => c.models.OfficerProfile.list({ filter: { verificationStatus: { eq: 'APPROVED' } }, nextToken, limit: 500 }));
  for (const o of officers.filter((x) => !x.simulated)) {
    await notify(o.id, {
      kind: 'cold_night', link: '/officer', titleEn: `Cold night tonight: ${t} °C`, titleHi: `आज रात कड़ाके की ठंड: ${t} °C`,
      bodyEn: 'Can you go On Duty?', bodyHi: 'क्या आप ड्यूटी पर आ सकते हैं?',
    });
  }
  const shelters = await listAll((nextToken) => c.models.Shelter.list({ nextToken, limit: 500 }));
  for (const s of shelters.filter((x) => x.managerUserId)) {
    await notify(s.managerUserId!, {
      kind: 'cold_night', link: '/manager', titleEn: `Cold night: ${t} °C`, titleHi: `ठंडी रात: ${t} °C`,
      bodyEn: 'Please update free beds and blankets before 21:00.', bodyHi: 'कृपया रात 9 बजे से पहले खाली बिस्तर और कंबल अपडेट करें।',
    });
  }
  return { ok: true, min, cold, notified: officers.length };
};
