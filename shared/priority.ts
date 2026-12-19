export const NEEDS = ['woman', 'child', 'elderly', 'disability', 'unwell', 'no_blanket', 'not_responding'] as const;
export type Need = (typeof NEEDS)[number];
export type Tier = 'normal' | 'low' | 'honor';

export const NEED_WEIGHTS: Partial<Record<Need, number>> = {
  not_responding: 30, child: 15, elderly: 12, unwell: 10, woman: 8, no_blanket: 5,
};
export const TIER_MULTIPLIER: Record<Tier, number> = { honor: 1.1, normal: 1.0, low: 0.6 };

/** Section 7.2 — deterministic priority score. */
export function priorityScore(input: { needs: string[]; peopleCount: number; coldNightMode: boolean; tier: Tier }): number {
  let score = 50;
  for (const n of new Set(input.needs)) score += NEED_WEIGHTS[n as Need] ?? 0;
  if (input.coldNightMode) score += 10;
  score += 2 * Math.max(1, Math.min(10, input.peopleCount));
  return Math.round(score * TIER_MULTIPLIER[input.tier] * 10) / 10;
}
