/** Rule-based recommendations and drive allocation (AI fallbacks for the Policy Report and Drive Planner agents). */

export interface ZoneDemand { zone: string; name: string; unmetNights: number; unmetPeople: number; lowStockShelters: number; demand: number }

export interface Recommendation { kind: string; zone?: string; shelterId?: string; textEn: string; textHi: string }

export const RECOMMEND = { unmetNightsForTent: 3, unmetPeopleForTent: 5, tentBeds: 40, lowStockThreshold: 20, lowQualityThreshold: 3 } as const;

export function recommendations(input: {
  zones: ZoneDemand[];
  shelters: { id: string; nameEn: string; nameHi: string; sanitation: number | null; safety: number | null; blanketsInStock: number }[];
  minTempC: number | null;
}): Recommendation[] {
  const out: Recommendation[] = [];
  const temp = input.minTempC !== null ? Math.max(Math.ceil(input.minTempC) + 2, 6) : 6;
  for (const z of input.zones) {
    if (z.unmetNights >= RECOMMEND.unmetNightsForTent && z.unmetPeople >= RECOMMEND.unmetPeopleForTent) {
      out.push({
        kind: 'temporary_shelter', zone: z.zone,
        textEn: `Add a temporary ${RECOMMEND.tentBeds}-bed tent near ${z.name} on nights below ${temp} °C (no free bed within 30 min on ${z.unmetNights} nights; ${z.unmetPeople} people affected).`,
        textHi: `${z.name} के पास ${temp} °C से ठंडी रातों में ${RECOMMEND.tentBeds} बिस्तर वाला अस्थायी टेंट लगाएँ (${z.unmetNights} रातों में 30 मिनट के भीतर कोई खाली बिस्तर नहीं मिला; ${z.unmetPeople} लोग प्रभावित)।`,
      });
    }
  }
  for (const s of input.shelters) {
    if (s.sanitation !== null && s.sanitation < RECOMMEND.lowQualityThreshold) {
      out.push({ kind: 'sanitation', shelterId: s.id,
        textEn: `Inspect toilets and cleaning at ${s.nameEn} (sanitation rating ${s.sanitation.toFixed(1)}/5).`,
        textHi: `${s.nameHi} में शौचालय और सफ़ाई की जाँच करें (सफ़ाई रेटिंग ${s.sanitation.toFixed(1)}/5)।` });
    }
    if (s.safety !== null && s.safety < RECOMMEND.lowQualityThreshold) {
      out.push({ kind: 'safety', shelterId: s.id,
        textEn: `Add night security or women staff at ${s.nameEn} (safety rating ${s.safety.toFixed(1)}/5).`,
        textHi: `${s.nameHi} में रात की सुरक्षा या महिला स्टाफ़ बढ़ाएँ (सुरक्षा रेटिंग ${s.safety.toFixed(1)}/5)।` });
    }
    if (s.blanketsInStock < RECOMMEND.lowStockThreshold) {
      out.push({ kind: 'blankets', shelterId: s.id,
        textEn: `Restock blankets at ${s.nameEn} (only ${s.blanketsInStock} in stock).`,
        textHi: `${s.nameHi} में कंबल दोबारा भेजें (सिर्फ़ ${s.blanketsInStock} बचे हैं)।` });
    }
  }
  return out;
}

/** Drive Planner fallback: split blankets proportionally to demand (unmet people + low-stock shelters), largest remainder. */
export function allocateBlankets(total: number, targets: { id: string; weight: number }[]): Record<string, number> {
  const valid = targets.filter((t) => t.weight > 0);
  const out: Record<string, number> = {};
  if (total <= 0 || valid.length === 0) return out;
  const sum = valid.reduce((a, t) => a + t.weight, 0);
  const raw = valid.map((t) => ({ id: t.id, exact: (total * t.weight) / sum }));
  let given = 0;
  for (const r of raw) { out[r.id] = Math.floor(r.exact); given += out[r.id]; }
  raw.sort((a, b) => (b.exact % 1) - (a.exact % 1));
  for (let i = 0; given < total; i = (i + 1) % raw.length) { out[raw[i].id]++; given++; }
  return out;
}
