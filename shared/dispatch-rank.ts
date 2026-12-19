import { haversineKm } from './geo';

export type Vehicle = 'walk' | 'two_wheeler' | 'car' | 'van';

export interface OfficerCandidate {
  id: string;
  lat: number;
  lng: number;
  vehicleType: Vehicle;
  blanketsInHand: number;
  rating: number;
  lastSeenAt: string;
  activeJobId?: string | null;
  verificationStatus: string;
  dutyPartition: string;
}

export const DISPATCH = {
  maxRadiusKm: 8,
  openJobRadiusKm: 15,
  maxCandidates: 5,
  lastSeenMinutes: 10,
  offerSeconds: 60,
  maxOffers: 5,
  escalationRetryMinutes: 2,
  escalationWindowMinutes: 60,
  blanketShortfallPenalty: 6,
} as const;

export const travelMode = (v: Vehicle): 'Pedestrian' | 'Car' => (v === 'walk' ? 'Pedestrian' : 'Car');

/** Fallback ETA when the route matrix call fails: km × 1.4 ÷ speed. */
export function fallbackEtaMinutes(km: number, v: Vehicle): number {
  const speed = v === 'walk' ? 5 : 20;
  return Math.round(((km * 1.4) / speed) * 60 * 10) / 10;
}

/** Step 1 — filter eligible officers and keep the nearest N within radius. */
export function eligibleCandidates<T extends OfficerCandidate>(
  officers: T[], lat: number, lng: number, now: Date, exclude: Set<string> = new Set(),
  radiusKm: number = DISPATCH.maxRadiusKm,
): (T & { distanceKm: number })[] {
  const cutoff = now.getTime() - DISPATCH.lastSeenMinutes * 60_000;
  return officers
    .filter((o) => o.dutyPartition === 'ON' && o.verificationStatus === 'APPROVED' && !o.activeJobId && !exclude.has(o.id))
    .filter((o) => new Date(o.lastSeenAt).getTime() >= cutoff)
    .map((o) => ({ ...o, distanceKm: haversineKm(lat, lng, o.lat, o.lng) }))
    .filter((o) => o.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, DISPATCH.maxCandidates);
}

/** Step 3 — rank: eta + blanket shortfall penalty − (rating − 3) × 2. Lower is better. */
export function rankScore(c: { etaMinutes: number; blanketsInHand: number; rating: number }, peopleCount: number): number {
  const penalty = c.blanketsInHand < peopleCount ? DISPATCH.blanketShortfallPenalty : 0;
  return Math.round((c.etaMinutes + penalty - (c.rating - 3) * 2) * 100) / 100;
}

export function rankCandidates<T extends { etaMinutes: number; blanketsInHand: number; rating: number; id: string }>(
  cands: T[], peopleCount: number,
): (T & { score: number })[] {
  return cands
    .map((c) => ({ ...c, score: rankScore(c, peopleCount) }))
    .sort((a, b) => a.score - b.score || a.id.localeCompare(b.id));
}
