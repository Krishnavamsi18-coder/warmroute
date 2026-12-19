import ngeohash from 'ngeohash';

export const DELHI_BBOX = { minLat: 28.4, maxLat: 28.9, minLng: 76.8, maxLng: 77.4 } as const;
export const DELHI_CENTER = { lat: 28.6139, lng: 77.209 } as const;

export function inDelhi(lat: number, lng: number): boolean {
  return lat >= DELHI_BBOX.minLat && lat <= DELHI_BBOX.maxLat && lng >= DELHI_BBOX.minLng && lng <= DELHI_BBOX.maxLng;
}

export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const geohash = (lat: number, lng: number, precision = 6) => ngeohash.encode(lat, lng, precision);
export const geohashCenter = (hash: string) => {
  const { latitude, longitude } = ngeohash.decode(hash);
  return { lat: latitude, lng: longitude };
};
export const geohashBounds = (hash: string) => {
  const [minLat, minLng, maxLat, maxLng] = ngeohash.decode_bbox(hash);
  return { minLat, minLng, maxLat, maxLng };
};
