import { haversineKm } from './geo';

export type Category = 'men' | 'women' | 'family' | 'special';

export interface ShelterLite {
  id: string; lat: number; lng: number; category: Category; bedsTotal: number; bedsOccupied: number; bedsHeld: number;
  openTonight: boolean; qualityScore: number;
}

export const freeBeds = (s: Pick<ShelterLite, 'bedsTotal' | 'bedsOccupied' | 'bedsHeld'>) =>
  Math.max(0, s.bedsTotal - s.bedsOccupied - s.bedsHeld);

/** Section 7.5 category rules. Returns allowed categories in preference order. */
export function allowedCategories(needs: string[]): Category[] {
  const n = new Set(needs);
  if (n.has('child')) return ['family', 'women'];
  if (n.has('woman')) return ['women', 'family'];
  if (n.has('elderly') || n.has('disability') || n.has('unwell')) return ['special', 'family', 'men', 'women'];
  return ['men', 'family', 'special'];
}

/** Rank by ETA (or fallback distance-based minutes) minus quality bonus; preferred categories first. */
export function matchShelters<T extends ShelterLite>(
  shelters: T[], lat: number, lng: number, needs: string[], beds: number,
  etaById: Record<string, number> = {},
): (T & { free: number; distanceKm: number; etaMinutes: number; score: number })[] {
  const allowed = allowedCategories(needs);
  return shelters
    .filter((s) => s.openTonight && allowed.includes(s.category) && freeBeds(s) >= beds)
    .map((s) => {
      const distanceKm = haversineKm(lat, lng, s.lat, s.lng);
      const etaMinutes = etaById[s.id] ?? Math.round(((distanceKm * 1.4) / 20) * 60);
      const catRank = allowed.indexOf(s.category);
      const score = etaMinutes + catRank * 8 - (s.qualityScore - 3) * 3;
      return { ...s, free: freeBeds(s), distanceKm, etaMinutes, score };
    })
    .sort((a, b) => a.score - b.score);
}
