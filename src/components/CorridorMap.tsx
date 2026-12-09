'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import { isValidCoordinate } from '@/lib/geo';
import type { TripStatus } from '@/lib/types';

type LeafletModule = typeof import('leaflet');
type LeafletMap = import('leaflet').Map;
type LeafletLayerGroup = import('leaflet').LayerGroup;
type LeafletTileLayer = import('leaflet').TileLayer;

export interface MapZone {
  id: string;
  code: string;
  name: string;
  centroidLat: number;
  centroidLng: number;
  radiusKm?: number;
  standardDwellMins?: number;
}

export interface MapHub {
  id: string;
  name: string;
  address?: string;
  lat: number;
  lng: number;
  supervisorName?: string | null;
}

export interface MapPickupStop {
  order: number;
  hubName: string;
  companyName: string;
  passengers?: number;
  lat: number;
  lng: number;
}

export interface MapTrip {
  id: string;
  tripCode: string;
  zoneId: string;
  status: TripStatus;
  totalPassengers?: number;
  totalTwoWheelers?: number;
  plannedDistanceKm?: number;
  detourPercent?: number;
  pickupSequence: MapPickupStop[];
}

function createPinIcon(L: LeafletModule, label: string, color: string) {
  return L.divIcon({
    className: '',
    iconSize: [36, 44],
    iconAnchor: [18, 42],
    html: `<div style="width:32px;height:32px;border:2px solid #ffffff;border-radius:50% 50% 50% 0;background:${color};box-shadow:0 2px 6px rgba(15,23,42,0.3);transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;"><span style="transform:rotate(45deg);color:#ffffff;font:700 12px Arial,sans-serif;text-shadow:0 1px 1px rgba(0,0,0,0.2);">${label}</span></div>`,
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getTripStyle(status: TripStatus): { color: string; dashArray?: string } {
  if (status === 'PROPOSED' || status === 'AWAITING_COMPANY_CONFIRMATION') {
    return { color: '#2563EB', dashArray: '7 6' };
  }
  if (status === 'COMPLETED') {
    return { color: '#0F172A' };
  }
  return { color: '#00A87E' };
}

export function CorridorMap({
  zones,
  hubs,
  trips,
  heightClassName,
  compact = false,
}: {
  zones: MapZone[];
  hubs: MapHub[];
  trips: MapTrip[];
  heightClassName?: string;
  compact?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layerGroupRef = useRef<LeafletLayerGroup | null>(null);
  const tileLayerRef = useRef<LeafletTileLayer | null>(null);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const leafletRef = useRef<LeafletModule | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [selectedTripId, setSelectedTripId] = useState<string>('ALL');
  const [tileProvider, setTileProvider] = useState<'esri' | 'osm'>('esri');
  const mapHeightClassName = heightClassName ?? (compact ? 'h-48' : 'h-[420px]');

  const activeTrips = useMemo(
    () => trips.filter((t) => t.status !== 'CANCELLED'),
    [trips],
  );

  const effectiveSelectedTripId =
    compact && activeTrips.length === 1 ? activeTrips[0].id : selectedTripId;

  const visibleTrips = useMemo(() => {
    if (effectiveSelectedTripId === 'ALL') return activeTrips.slice(0, 12);
    return activeTrips.filter((t) => t.id === effectiveSelectedTripId);
  }, [activeTrips, effectiveSelectedTripId]);

  const selectedTrip = useMemo(
    () => (compact ? null : (activeTrips.find((t) => t.id === effectiveSelectedTripId) ?? null)),
    [activeTrips, effectiveSelectedTripId, compact],
  );

  useEffect(() => {
    let cancelled = false;

    async function initMap() {
      if (!containerRef.current || mapRef.current) return;
      const mod = await import('leaflet');
      const L = ((mod as unknown as { default?: LeafletModule }).default ?? mod) as LeafletModule;
      if (cancelled || !containerRef.current) return;

      leafletRef.current = L;
      const map = L.map(containerRef.current, {
        center: [12.955, 77.675],
        zoom: 12,
        zoomControl: true,
        scrollWheelZoom: !compact,
      });

      const layerGroup = L.layerGroup().addTo(map);
      mapRef.current = map;
      layerGroupRef.current = layerGroup;
      const observer = new ResizeObserver(() => map.invalidateSize());
      observer.observe(containerRef.current);
      resizeObserverRef.current = observer;
      setMapReady(true);
    }

    void initMap();

    return () => {
      cancelled = true;
      resizeObserverRef.current?.disconnect();
      resizeObserverRef.current = null;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
        tileLayerRef.current = null;
      }
    };
  }, [compact]);

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!mapReady || !L || !map) return;

    tileLayerRef.current?.remove();
    tileLayerRef.current =
      tileProvider === 'esri'
        ? L.tileLayer(
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
            {
              attribution:
                'Tiles &copy; Esri — Source: Esri, TomTom, Garmin, FAO, NOAA, USGS, and the GIS User Community',
              maxZoom: 19,
            },
          ).addTo(map)
        : L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap contributors',
            maxZoom: 19,
          }).addTo(map);
  }, [mapReady, tileProvider]);

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    if (!mapReady || !L || !map || !layerGroup) return;

    layerGroup.clearLayers();
    const boundsPoints: [number, number][] = [];
    const zoneMap = new Map(zones.map((z) => [z.id, z]));

    zones.forEach((zone) => {
      if (!isValidCoordinate(zone.centroidLat, zone.centroidLng)) return;
      const pos: [number, number] = [zone.centroidLat, zone.centroidLng];
      boundsPoints.push(pos);

      L.circle(pos, {
        radius: Math.max(400, (zone.radiusKm ?? 1.5) * 1000),
        color: '#00B386',
        weight: 1.5,
        fillColor: '#00C896',
        fillOpacity: 0.1,
      }).addTo(layerGroup);

      const metaLine =
        zone.radiusKm !== undefined
          ? `<div style="font-size:12px;color:#475569;">Radius: ${zone.radiusKm} km${zone.standardDwellMins ? ` · Dwell: ${zone.standardDwellMins} mins` : ''}</div>`
          : '';

      L.marker(pos, { icon: createPinIcon(L, 'Z', '#00B386') })
        .bindPopup(
          `<div style="min-width:170px;font-family:sans-serif;">
            <div style="font-size:11px;font-weight:700;color:#00A87E;text-transform:uppercase;">Delivery Zone (${escapeHtml(zone.code)})</div>
            <div style="font-size:14px;font-weight:700;color:#0F172A;margin:2px 0;">${escapeHtml(zone.name)}</div>
            ${metaLine}
          </div>`,
        )
        .addTo(layerGroup);
    });

    hubs.forEach((hub) => {
      if (!isValidCoordinate(hub.lat, hub.lng)) return;
      const pos: [number, number] = [hub.lat, hub.lng];
      boundsPoints.push(pos);

      const addressLine = hub.address
        ? `<div style="font-size:12px;color:#475569;">${escapeHtml(hub.address)}</div>`
        : '';
      const supervisorLine = hub.supervisorName
        ? `<div style="font-size:11px;color:#64748B;margin-top:4px;">Lead: ${escapeHtml(hub.supervisorName)}</div>`
        : '';

      L.marker(pos, { icon: createPinIcon(L, 'H', '#0F172A') })
        .bindPopup(
          `<div style="min-width:180px;font-family:sans-serif;">
            <div style="font-size:11px;font-weight:700;color:#2563EB;text-transform:uppercase;">Pickup Hub</div>
            <div style="font-size:14px;font-weight:700;color:#0F172A;margin:2px 0;">${escapeHtml(hub.name)}</div>
            ${addressLine}
            ${supervisorLine}
          </div>`,
        )
        .addTo(layerGroup);
    });

    visibleTrips.forEach((trip) => {
      const targetZone = zoneMap.get(trip.zoneId);
      if (!targetZone || trip.pickupSequence.length === 0) return;

      const sortedStops = [...trip.pickupSequence].sort((a, b) => a.order - b.order);
      const pathCoords: [number, number][] = [];

      sortedStops.forEach((stop) => {
        if (isValidCoordinate(stop.lat, stop.lng)) {
          const stopPosition: [number, number] = [stop.lat, stop.lng];
          pathCoords.push(stopPosition);
          boundsPoints.push(stopPosition);
        }
      });

      if (isValidCoordinate(targetZone.centroidLat, targetZone.centroidLng)) {
        const zonePosition: [number, number] = [
          targetZone.centroidLat,
          targetZone.centroidLng,
        ];
        pathCoords.push(zonePosition);
        boundsPoints.push(zonePosition);
      }

      if (pathCoords.length < 2) return;

      const style = getTripStyle(trip.status);
      const companiesList = Array.from(new Set(sortedStops.map((s) => s.companyName))).join(', ');

      L.polyline(pathCoords, {
        color: style.color,
        weight: effectiveSelectedTripId === trip.id ? 5 : 3.5,
        opacity: 0.9,
        dashArray: style.dashArray,
      })
        .bindPopup(
          `<div style="min-width:200px;font-family:sans-serif;">
            <div style="font-size:11px;font-weight:700;color:${style.color};text-transform:uppercase;">${escapeHtml(trip.status.replace(/_/g, ' '))}</div>
            <div style="font-size:14px;font-weight:700;color:#0F172A;margin:2px 0;">${escapeHtml(trip.tripCode)} → ${escapeHtml(targetZone.name)}</div>
            <div style="font-size:12px;color:#334155;">Companies: <strong>${escapeHtml(companiesList)}</strong></div>
            ${trip.totalPassengers !== undefined ? `<div style="font-size:12px;color:#475569;margin-top:2px;">${trip.totalPassengers} Riders${trip.totalTwoWheelers !== undefined ? ` · ${trip.totalTwoWheelers} 2-Wheelers` : ''}</div>` : ''}
            ${trip.plannedDistanceKm !== undefined ? `<div style="font-size:12px;color:#475569;">Distance: ${trip.plannedDistanceKm} km${trip.detourPercent !== undefined ? ` (Detour: ${trip.detourPercent}%)` : ''}</div>` : ''}
          </div>`,
        )
        .addTo(layerGroup);

      if (effectiveSelectedTripId === trip.id) {
        sortedStops.forEach((stop) => {
          if (!isValidCoordinate(stop.lat, stop.lng)) return;
          L.marker([stop.lat, stop.lng], {
            icon: createPinIcon(L, String(stop.order), '#2563EB'),
            zIndexOffset: 500,
          })
            .bindPopup(
              `<div style="font-family:sans-serif;">
                <div style="font-size:11px;font-weight:700;color:#2563EB;">Stop #${stop.order} · ${escapeHtml(stop.companyName)}</div>
                <div style="font-size:13px;font-weight:700;color:#0F172A;">${escapeHtml(stop.hubName)}</div>
                ${stop.passengers !== undefined ? `<div style="font-size:12px;color:#475569;">Boarding: ${stop.passengers} riders</div>` : ''}
              </div>`,
            )
            .addTo(layerGroup);
        });
      }
    });

    if (boundsPoints.length > 0) {
      map.invalidateSize();
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [44, 44], maxZoom: 13 });
    } else {
      map.invalidateSize();
      map.setView([12.955, 77.675], 12);
    }
  }, [mapReady, zones, hubs, visibleTrips, effectiveSelectedTripId]);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/80 px-3.5 py-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
          <span>{compact ? 'Bengaluru Route Map' : 'Bengaluru Live Corridor Map'}</span>
          {!compact && (
            <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-medium text-slate-600">
              {hubs.length} Hubs · {zones.length} Zones · {activeTrips.length} Trips
            </span>
          )}
        </div>

        {!compact && activeTrips.length > 0 && (
          <div className="flex items-center gap-2">
            <label htmlFor="corridor-trip-filter" className="text-xs font-medium text-slate-500">
              Route View:
            </label>
            <select
              id="corridor-trip-filter"
              value={selectedTripId}
              onChange={(e) => setSelectedTripId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 shadow-sm focus:border-teal-600 focus:outline-none"
            >
              <option value="ALL">All Active Corridors ({activeTrips.length})</option>
              {activeTrips.map((trip) => (
                <option key={trip.id} value={trip.id}>
                  {trip.tripCode} ({trip.totalPassengers ?? '—'} riders · {trip.status.replace(/_/g, ' ')})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {selectedTrip && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 bg-blue-50/70 px-4 py-2 text-xs text-slate-700">
          <div>
            <span className="font-bold text-blue-900">{selectedTrip.tripCode}:</span>{' '}
            {selectedTrip.pickupSequence
              .slice()
              .sort((a, b) => a.order - b.order)
              .map((s) => `${s.order}. ${s.hubName} (${s.passengers})`)
              .join(' → ')}
          </div>
          {selectedTrip.plannedDistanceKm !== undefined && (
            <span className="font-semibold text-blue-800">
              {selectedTrip.plannedDistanceKm} km · {selectedTrip.detourPercent ?? 0}% detour
            </span>
          )}
        </div>
      )}

      <div className="relative">
        <div
          ref={containerRef}
          className={`relative z-0 w-full ${mapHeightClassName}`}
          aria-label="Bengaluru Hub and Delivery Zone Corridor Map"
        />
        <div
          className="absolute right-2 top-2 z-[1000] inline-flex rounded-full border border-slate-200 bg-white/95 p-0.5 text-[11px] font-semibold shadow-md"
          role="group"
          aria-label="Map tile layer"
        >
          <button
            type="button"
            aria-pressed={tileProvider === 'esri'}
            onClick={() => setTileProvider('esri')}
            className={`rounded-full px-2.5 py-1 ${tileProvider === 'esri' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            Esri
          </button>
          <button
            type="button"
            aria-pressed={tileProvider === 'osm'}
            onClick={() => setTileProvider('osm')}
            className={`rounded-full px-2.5 py-1 ${tileProvider === 'osm' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            OpenStreetMap
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3.5 border-t border-slate-200/80 bg-white px-3.5 py-2 text-[11px] font-medium text-slate-700">
        <span className="flex items-center gap-1.5">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-slate-900 text-[10px] font-bold text-white">
            H
          </span>
          Pickup Hub
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-[10px] font-bold text-white">
            Z
          </span>
          Delivery Zone
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1 w-4 rounded bg-teal-600" />
          Active Route
        </span>
      </div>
    </div>
  );
}