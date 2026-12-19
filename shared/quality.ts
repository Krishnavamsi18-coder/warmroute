export const RATING_KEYS = ['cleanliness', 'sanitation', 'safety', 'warmth', 'staffBehaviour', 'food'] as const;
export type RatingKey = (typeof RATING_KEYS)[number];
export const RATING_WEIGHTS: Record<RatingKey, number> = {
  cleanliness: 1, sanitation: 1.5, safety: 1.5, warmth: 1, staffBehaviour: 1, food: 1,
};
export const QUALITY_WINDOW_DAYS = 60;
export const DEFAULT_QUALITY = 3.5;

/** Weighted average of last-60-day ratings (sanitation and safety ×1.5). */
export function qualityScore(feedback: { ratings?: Partial<Record<RatingKey, number | null>> | null; createdAt: string }[], now: Date): number {
  const cutoff = now.getTime() - QUALITY_WINDOW_DAYS * 86_400_000;
  let sum = 0;
  let weight = 0;
  for (const f of feedback) {
    if (new Date(f.createdAt).getTime() < cutoff || !f.ratings) continue;
    for (const k of RATING_KEYS) {
      const v = f.ratings[k];
      if (typeof v === 'number' && v >= 1 && v <= 5) { sum += v * RATING_WEIGHTS[k]; weight += RATING_WEIGHTS[k]; }
    }
  }
  return weight === 0 ? DEFAULT_QUALITY : Math.round((sum / weight) * 100) / 100;
}
