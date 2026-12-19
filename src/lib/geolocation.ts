/** Foreground-only location (Section 6). Never requested at sign-up or app open. */
export type GeoResult = { ok: true; lat: number; lng: number; accuracy: number } | { ok: false; reason: 'denied' | 'unavailable' | 'timeout' | 'unsupported' };

export function getPosition(timeoutMs = 12000): Promise<GeoResult> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve({ ok: false, reason: 'unsupported' });
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ ok: true, lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => resolve({ ok: false, reason: e.code === 1 ? 'denied' : e.code === 3 ? 'timeout' : 'unavailable' }),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 },
    );
  });
}

export function watchPosition(onPos: (lat: number, lng: number) => void, onError: (reason: string) => void): () => void {
  if (!('geolocation' in navigator)) { onError('unsupported'); return () => undefined; }
  const id = navigator.geolocation.watchPosition(
    (p) => onPos(p.coords.latitude, p.coords.longitude),
    (e) => onError(e.code === 1 ? 'denied' : 'unavailable'),
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}
