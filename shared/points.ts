/** Section 10.1 — cold-weighted Warmth Points. */
export const POINT_BASE = {
  verified_report: 10,
  handover_code: 15,
  officer_job: 20,
  survey_collected: 5,
  shelter_update_on_time: 5,
  blanket_delivered: 3,
} as const;
export type PointKind = keyof typeof POINT_BASE;

export function coldMultiplier(nightMinTempC: number | null | undefined): number {
  const t = nightMinTempC ?? 12;
  return Math.round((1 + Math.max(0, 12 - t) * 0.1) * 100) / 100;
}

export function warmthPoints(kind: PointKind, nightMinTempC: number | null | undefined, quantity = 1, tier: string = 'normal'): number {
  if (tier === 'low') return 0; // points frozen in low tier
  return Math.round(POINT_BASE[kind] * quantity * coldMultiplier(nightMinTempC));
}

export const OFFICER_TITLES = [
  { id: 'dilli_ki_dhoop', minJobs: 50 },
  { id: 'thand_ka_prahari', minColdJobs: 25 },
  { id: 'raat_ka_saathi', minJobs: 10 },
  { id: 'pehla_kadam', minJobs: 1 },
] as const;

export function officerTitles(jobs: number, coldJobs: number): string[] {
  const t: string[] = [];
  if (jobs >= 1) t.push('pehla_kadam');
  if (jobs >= 10) t.push('raat_ka_saathi');
  if (coldJobs >= 25) t.push('thand_ka_prahari');
  if (jobs >= 50) t.push('dilli_ki_dhoop');
  return t;
}
