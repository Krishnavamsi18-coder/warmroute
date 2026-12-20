import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
// MapLibre 6 loads its worker relative to its own module; give it a Vite-bundled worker so dev and build both work.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
maplibregl.setWorkerUrl(workerUrl);
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Feature, FeatureCollection } from 'geojson';
import { useTranslation } from 'react-i18next';
import { mapStyle, osmStyle } from '../lib/geo';
import { DELHI_CENTER } from '../../shared/geo';

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  color?: string;
  size?: number;
  label?: string;
  kind?: 'dot' | 'officer' | 'person' | 'shelter' | 'star';
  pulse?: boolean;
  onClick?: () => void;
}

interface Props {
  center?: { lat: number; lng: number };
  zoom?: number;
  markers?: MapMarker[];
  line?: [number, number][] | null;
  heat?: { lat: number; lng: number; weight: number }[];
  pin?: { lat: number; lng: number } | null;
  onPinMove?: (p: { lat: number; lng: number }) => void;
  onMapClick?: (p: { lat: number; lng: number }) => void;
  fitToMarkers?: boolean;
  className?: string;
  ariaLabel: string;
}

const ICONS: Record<string, string> = {
  officer: '<svg viewBox="0 0 24 24" width="18" height="18" fill="#070B18"><circle cx="12" cy="7" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z"/></svg>',
  person: '<svg viewBox="0 0 24 24" width="18" height="18" fill="#070B18"><path d="M12 3c-1 3-4 4.5-4 8a4 4 0 0 0 8 0c0-3.5-3-5-4-8z"/></svg>',
  shelter: '<svg viewBox="0 0 24 24" width="16" height="16" fill="#070B18"><path d="M3 11 12 4l9 7v9H3z"/></svg>',
};

function markerEl(m: MapMarker) {
  const size = m.size ?? (m.kind === 'dot' ? 18 : 34);
  // Clickable markers get a transparent hit area of at least 32 px around the visible dot (WCAG target size).
  const el = document.createElement(m.onClick ? 'button' : 'div');
  el.className = 'wr-marker';
  el.setAttribute('aria-label', m.label ?? '');
  if (m.label) el.title = m.label;
  const hit = m.onClick ? Math.max(size, 32) : size;
  Object.assign(el.style, { width: `${hit}px`, height: `${hit}px`, display: 'grid', placeItems: 'center', cursor: m.onClick ? 'pointer' : 'default', background: 'transparent', border: '0', padding: '0' } as CSSStyleDeclaration);
  const dot = document.createElement('span');
  Object.assign(dot.style, {
    width: `${size}px`, height: `${size}px`, borderRadius: '9999px', background: m.color ?? '#FF8A3D', border: '2px solid rgba(255,255,255,.85)',
    display: 'grid', placeItems: 'center', boxShadow: `0 0 ${m.pulse ? 22 : 10}px ${m.color ?? '#FF8A3D'}`, transition: 'transform .3s', boxSizing: 'border-box',
  } as CSSStyleDeclaration);
  if (m.kind && ICONS[m.kind]) dot.innerHTML = ICONS[m.kind];
  el.appendChild(dot);
  if (m.onClick) el.addEventListener('click', (e) => { e.stopPropagation(); m.onClick!(); });
  return el;
}

export function MapView({ center, zoom = 11, markers = [], line, heat, pin, onPinMove, onMapClick, fitToMarkers, className = '', ariaLabel }: Props) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const live = useRef<Map<string, maplibregl.Marker>>(new Map());
  const pinRef = useRef<maplibregl.Marker | null>(null);
  const [ready, setReady] = useState(false);
  const [fallback, setFallback] = useState(false);
  const cbs = useRef({ onPinMove, onMapClick });
  cbs.current = { onPinMove, onMapClick };

  useEffect(() => {
    if (!ref.current) return;
    const c = center ?? DELHI_CENTER;
    const m = new maplibregl.Map({ container: ref.current, style: mapStyle(), center: [c.lng, c.lat], zoom, attributionControl: { compact: true } });
    map.current = m;
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    let loaded = false;
    m.on('load', () => { loaded = true; setReady(true); });
    m.on('error', (e: maplibregl.ErrorEvent) => {
      if (!loaded && !fallback) {
        console.warn('Amazon Location style failed, using OpenStreetMap fallback', e.error?.message);
        setFallback(true);
        m.setStyle(osmStyle);
        m.once('styledata', () => setReady(true));
      }
    });
    m.on('click', (e: maplibregl.MapMouseEvent) => cbs.current.onMapClick?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    return () => { m.remove(); map.current = null; live.current.clear(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Markers (diffed by id so moving officers animate rather than flash).
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const seen = new Set<string>();
    for (const mk of markers) {
      seen.add(mk.id);
      const existing = live.current.get(mk.id);
      if (existing) {
        existing.setLngLat([mk.lng, mk.lat]);
        const el = existing.getElement();
        const dot = (el.firstElementChild as HTMLElement | null) ?? el;
        dot.style.background = mk.color ?? '#FF8A3D';
        dot.style.boxShadow = `0 0 ${mk.pulse ? 22 : 10}px ${mk.color ?? '#FF8A3D'}`;
        if (mk.label) { el.title = mk.label; el.setAttribute('aria-label', mk.label); }
      } else {
        live.current.set(mk.id, new maplibregl.Marker({ element: markerEl(mk) }).setLngLat([mk.lng, mk.lat]).addTo(m));
      }
    }
    for (const [id, mk] of live.current) if (!seen.has(id)) { mk.remove(); live.current.delete(id); }
    if (fitToMarkers && markers.length > 1) {
      const b = new maplibregl.LngLatBounds();
      markers.forEach((x) => b.extend([x.lng, x.lat]));
      m.fitBounds(b, { padding: 60, maxZoom: 15, duration: 600 });
    }
  }, [markers, fitToMarkers]);

  // Draggable pin for reports.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!pin) { pinRef.current?.remove(); pinRef.current = null; return; }
    if (!pinRef.current) {
      const el = document.createElement('div');
      el.innerHTML = '<svg viewBox="0 0 32 44" width="36" height="48"><path d="M16 0C7 0 0 7 0 16c0 12 16 28 16 28s16-16 16-28C32 7 25 0 16 0z" fill="#F06A1F" stroke="white" stroke-width="2"/><circle cx="16" cy="16" r="6" fill="#070B18"/></svg>';
      el.setAttribute('aria-label', t('map.pin'));
      pinRef.current = new maplibregl.Marker({ element: el, draggable: true, anchor: 'bottom' }).setLngLat([pin.lng, pin.lat]).addTo(m);
      pinRef.current.on('dragend', () => {
        const p = pinRef.current!.getLngLat();
        cbs.current.onPinMove?.({ lat: p.lat, lng: p.lng });
      });
      m.flyTo({ center: [pin.lng, pin.lat], zoom: Math.max(m.getZoom(), 15), duration: 700 });
    } else {
      const cur = pinRef.current.getLngLat();
      if (Math.abs(cur.lat - pin.lat) > 1e-6 || Math.abs(cur.lng - pin.lng) > 1e-6) {
        pinRef.current.setLngLat([pin.lng, pin.lat]);
        m.flyTo({ center: [pin.lng, pin.lat], zoom: Math.max(m.getZoom(), 15), duration: 500 });
      }
    }
  }, [pin, t]);

  // Route line + heat layer.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const apply = () => {
      const lineData = { type: 'Feature', geometry: { type: 'LineString', coordinates: line ?? [] }, properties: {} } as Feature;
      if (m.getSource('route')) (m.getSource('route') as maplibregl.GeoJSONSource).setData(lineData);
      else {
        m.addSource('route', { type: 'geojson', data: lineData });
        m.addLayer({ id: 'route', type: 'line', source: 'route', paint: { 'line-color': '#FF8A3D', 'line-width': 5, 'line-opacity': 0.9 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
      }
      const heatData = { type: 'FeatureCollection', features: (heat ?? []).map((h) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [h.lng, h.lat] }, properties: { w: h.weight } })) } as FeatureCollection;
      if (m.getSource('heat')) (m.getSource('heat') as maplibregl.GeoJSONSource).setData(heatData);
      else if (heat) {
        m.addSource('heat', { type: 'geojson', data: heatData });
        m.addLayer({
          id: 'heat', type: 'heatmap', source: 'heat',
          paint: {
            'heatmap-weight': ['interpolate', ['linear'], ['get', 'w'], 0, 0, 20, 1],
            'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 9, 30, 14, 70],
            'heatmap-intensity': 1.2,
            'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0,0,0,0)', 0.2, 'rgba(147,197,253,.35)', 0.5, 'rgba(245,158,11,.6)', 0.8, 'rgba(249,115,22,.8)', 1, 'rgba(239,68,68,.9)'],
          },
        });
      }
    };
    if (m.isStyleLoaded()) apply(); else m.once('idle', apply);
  }, [line, heat, ready]);

  useEffect(() => {
    if (center && map.current && !pin) map.current.easeTo({ center: [center.lng, center.lat], duration: 600 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center?.lat, center?.lng]);

  return (
    <div className={`relative overflow-hidden rounded-md border border-white/10 ${className}`}>
      <div ref={ref} className="h-full w-full" role="region" aria-label={ariaLabel} />
      {fallback && <span className="absolute left-2 bottom-2 z-10 rounded-md bg-night-900/80 px-2 py-1 text-xs text-paper/70">{t('map.fallback')}</span>}
    </div>
  );
}
