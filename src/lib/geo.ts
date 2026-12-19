import type { StyleSpecification } from 'maplibre-gl';
import { custom } from './outputs';
import { DELHI_BBOX } from '../../shared/geo';

const REGION = 'us-east-1';
const key = () => custom.locationApiKey ?? '';

export const hasLocationKey = () => Boolean(key());

/** Amazon Location v2 map style (dark), or OpenStreetMap raster fallback. */
export function mapStyle(): string | StyleSpecification {
  if (key()) return `https://maps.geo.${REGION}.amazonaws.com/v2/styles/Standard/descriptors?key=${key()}&color-scheme=Dark`;
  return osmStyle;
}

export const osmStyle: StyleSpecification = {
  version: 8,
  sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, attribution: '© OpenStreetMap contributors' } },
  layers: [{ id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-brightness-max': 0.55, 'raster-saturation': -0.6 } }],
};

async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`location ${r.status}`);
  return r.json() as Promise<T>;
}

/** Reverse geocode a pin to a landmark (Amazon Location Places). */
export async function reverseGeocode(lat: number, lng: number, lang = 'en'): Promise<string | null> {
  if (!key()) return null;
  try {
    const r = await post<{ ResultItems?: { Title?: string; Address?: { Label?: string; Street?: string; District?: string; SubDistrict?: string; Locality?: string } }[] }>(
      `https://places.geo.${REGION}.amazonaws.com/v2/reverse-geocode?key=${key()}`,
      { QueryPosition: [lng, lat], MaxResults: 1, Language: lang },
    );
    const it = r.ResultItems?.[0];
    if (!it) return null;
    const a = it.Address;
    return [a?.Street, a?.SubDistrict ?? a?.District, a?.Locality].filter(Boolean).slice(0, 3).join(', ') || it.Title || null;
  } catch {
    return null;
  }
}

export interface PlaceHit { title: string; lat: number; lng: number }

/** Landmark search filtered to Delhi. */
export async function searchPlaces(text: string, near?: { lat: number; lng: number }): Promise<PlaceHit[]> {
  if (!key() || text.trim().length < 3) return [];
  const b = DELHI_BBOX;
  const r = await post<{ ResultItems?: { Title?: string; Position?: [number, number] }[] }>(
    `https://places.geo.${REGION}.amazonaws.com/v2/search-text?key=${key()}`,
    {
      QueryText: text, MaxResults: 6,
      ...(near ? { BiasPosition: [near.lng, near.lat] } : {}),
      Filter: { BoundingBox: [b.minLng, b.minLat, b.maxLng, b.maxLat], IncludeCountries: ['IND'] },
      ...(near ? {} : { BiasPosition: [77.209, 28.6139] }),
    },
  ).catch(() => ({ ResultItems: [] }));
  return (r.ResultItems ?? []).filter((i) => i.Position).map((i) => ({ title: i.Title ?? '', lng: i.Position![0], lat: i.Position![1] }));
}

/** Route line for officer navigation (Amazon Location Routes). */
export async function routeLine(from: { lat: number; lng: number }, to: { lat: number; lng: number }, mode: 'Car' | 'Pedestrian' = 'Car') {
  if (!key()) return null;
  try {
    const r = await post<{ Routes?: { Summary?: { Duration?: number; Distance?: number }; Legs?: { Geometry?: { LineString?: [number, number][] } }[] }[] }>(
      `https://routes.geo.${REGION}.amazonaws.com/v2/routes?key=${key()}`,
      { Origin: [from.lng, from.lat], Destination: [to.lng, to.lat], TravelMode: mode, LegGeometryFormat: 'Simple' },
    );
    const route = r.Routes?.[0];
    if (!route) return null;
    const coords = (route.Legs ?? []).flatMap((l) => l.Geometry?.LineString ?? []);
    return { coords, minutes: Math.round((route.Summary?.Duration ?? 0) / 60), km: Math.round((route.Summary?.Distance ?? 0) / 100) / 10 };
  } catch {
    return null;
  }
}

export const googleMapsLink = (lat: number, lng: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
