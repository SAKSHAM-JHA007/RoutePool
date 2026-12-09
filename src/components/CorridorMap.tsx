'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import { isValidCoordinate } from '@/lib/geo';
import type { TripStatus } from '@/lib/types';

type LeafletModule = typeof import('leaflet');
type LeafletMap = import('leaflet').Map;
type LeafletLayerGroup = import('leaflet').LayerGroup;
type LeafletMarker = import('leaflet').Marker;
type LeafletTileLayer = import('leaflet').TileLayer;
type Coordinate = [number, number];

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
  passengerCapacity?: number;
  twoWheelerCapacity?: number;
  plannedDistanceKm?: number;
  detourPercent?: number;
  returnPooled?: boolean;
  pickupSequence: MapPickupStop[];
}

const roadRouteCache = new Map<string, Coordinate[]>();

function createPinIcon(L: LeafletModule, label: string, color: string, size = 32) {
  return L.divIcon({
    className: '',
    iconSize: [size + 4, size + 12],
    iconAnchor: [(size + 4) / 2, size + 10],
    html: `<div style="width:${size}px;height:${size}px;border:2px solid #ffffff;border-radius:50% 50% 50% 0;background:${color};box-shadow:0 2px 6px rgba(15,23,42,0.3);transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;"><span style="transform:rotate(45deg);color:#ffffff;font:700 12px Arial,sans-serif;text-shadow:0 1px 1px rgba(0,0,0,0.2);">${label}</span></div>`,
  });
}

function getRoutePoints(trip: MapTrip, zone: MapZone, returnShift: boolean): Coordinate[] {
  const pickupPoints = [...trip.pickupSequence]
    .sort((a, b) => a.order - b.order)
    .filter((stop) => isValidCoordinate(stop.lat, stop.lng))
    .map((stop): Coordinate => [stop.lat, stop.lng]);
  const zonePoint: Coordinate = [zone.centroidLat, zone.centroidLng];
  if (!isValidCoordinate(zonePoint[0], zonePoint[1])) return [];
  return returnShift ? [zonePoint, ...pickupPoints.reverse()] : [...pickupPoints, zonePoint];
}

function getRouteCacheKey(points: Coordinate[]): string {
  return points.map(([lat, lng]) => `${lat},${lng}`).join(';');
}

function getPointAlongRoute(points: Coordinate[], progress: number): Coordinate | null {
  if (points.length === 0) return null;
  if (points.length === 1) return points[0];

  const lengths = points.slice(1).map(([lat, lng], index) => {
    const [prevLat, prevLng] = points[index];
    const averageLatitude = ((lat + prevLat) / 2) * (Math.PI / 180);
    return Math.hypot(lat - prevLat, (lng - prevLng) * Math.cos(averageLatitude));
  });
  const totalLength = lengths.reduce((sum, length) => sum + length, 0);
  if (totalLength === 0) return points[0];

  let remaining = totalLength * progress;
  for (let index = 0; index < lengths.length; index += 1) {
    const segmentLength = lengths[index];
    if (remaining <= segmentLength) {
      const ratio = segmentLength === 0 ? 0 : remaining / segmentLength;
      const [startLat, startLng] = points[index];
      const [endLat, endLng] = points[index + 1];
      return [startLat + (endLat - startLat) * ratio, startLng + (endLng - startLng) * ratio];
    }
    remaining -= segmentLength;
  }
  return points[points.length - 1];
}

function liveShuttlePopup(trip: MapTrip, progress: number): string {
  return `<div style="min-width:150px;font-family:sans-serif;">
    <div style="font-size:13px;font-weight:700;color:#0F172A;">${escapeHtml(trip.tripCode)}</div>
    <div style="font-size:11px;color:#475569;">${escapeHtml(trip.status.replace(/_/g, ' '))} · ${trip.totalPassengers ?? '—'} riders</div>
    <div style="font-size:11px;color:#475569;">Live progress: ${Math.round(progress * 100)}%</div>
  </div>`;
}

function createLiveShuttleIcon(L: LeafletModule) {
  return L.divIcon({
    className: 'rp-shuttle-leaflet-icon',
    iconSize: [42, 42],
    iconAnchor: [21, 21],
    html: '<div class="rp-shuttle-pin"><span class="rp-shuttle-pulse"></span><span class="rp-shuttle-emoji">🚐</span></div>',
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
  const shuttleMarkersRef = useRef(new Map<string, LeafletMarker>());
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const leafletRef = useRef<LeafletModule | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [selectedTripId, setSelectedTripId] = useState<string>('ALL');
  const [tileProvider, setTileProvider] = useState<'esri' | 'osm'>('esri');
  const [shiftMode, setShiftMode] = useState<'outbound' | 'return'>('outbound');
  const [roadRouteRevision, setRoadRouteRevision] = useState(0);
  const [routingFallbackKeys, setRoutingFallbackKeys] = useState<Set<string>>(() => new Set());
  const [shuttleProgress, setShuttleProgress] = useState(0);
  const mapHeightClassName = heightClassName ?? (compact ? 'h-48' : 'h-[420px]');

  const activeTrips = useMemo(() => trips.filter((t) => t.status !== 'CANCELLED'), [trips]);
  const shiftTrips = useMemo(
    () => (shiftMode === 'return' ? activeTrips.filter((trip) => trip.returnPooled) : activeTrips),
    [activeTrips, shiftMode],
  );

  const effectiveSelectedTripId =
    compact && shiftTrips.length === 1 ? shiftTrips[0].id : selectedTripId;

  const visibleTrips = useMemo(() => {
    if (effectiveSelectedTripId === 'ALL') return shiftTrips.slice(0, 12);
    return shiftTrips.filter((t) => t.id === effectiveSelectedTripId);
  }, [effectiveSelectedTripId, shiftTrips]);

  const selectedTrip = useMemo(
    () => (compact ? null : (shiftTrips.find((t) => t.id === effectiveSelectedTripId) ?? null)),
    [compact, effectiveSelectedTripId, shiftTrips],
  );
  const hasLiveVisibleTrips = visibleTrips.some(
    (trip) => trip.status === 'IN_PROGRESS' || trip.status === 'RETURN_JOURNEY',
  );
  const visibleRoutingFallbackCount = visibleTrips.reduce((count, trip) => {
    const zone = zones.find((candidate) => candidate.id === trip.zoneId);
    if (!zone) return count;
    const routePoints = getRoutePoints(
      trip,
      zone,
      shiftMode === 'return' || trip.status === 'RETURN_JOURNEY',
    );
    return count + (routingFallbackKeys.has(getRouteCacheKey(routePoints)) ? 1 : 0);
  }, 0);

  useEffect(() => {
    const shuttleMarkers = shuttleMarkersRef.current;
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
        shuttleMarkers.clear();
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
    let cancelled = false;
    let activeController: AbortController | null = null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    async function fetchRoadRoutes() {
      const zoneMap = new Map(zones.map((zone) => [zone.id, zone]));
      for (const trip of visibleTrips) {
        if (cancelled) return;
        const zone = zoneMap.get(trip.zoneId);
        if (!zone) continue;

        const routePoints = getRoutePoints(
          trip,
          zone,
          shiftMode === 'return' || trip.status === 'RETURN_JOURNEY',
        );
        if (routePoints.length < 2) continue;
        const cacheKey = getRouteCacheKey(routePoints);
        if (roadRouteCache.has(cacheKey)) continue;

        const routeCoordinates = routePoints.map(([lat, lng]) => `${lng},${lat}`).join(';');
        const controller = new AbortController();
        activeController = controller;
        timeoutId = setTimeout(() => controller.abort(), 8000);

        try {
          const response = await fetch(
            `https://router.project-osrm.org/route/v1/driving/${routeCoordinates}?overview=full&geometries=geojson`,
            { signal: controller.signal },
          );
          if (!response.ok) throw new Error(`OSRM request failed (${response.status})`);
          const data = (await response.json()) as {
            code?: string;
            routes?: Array<{ geometry?: { coordinates?: number[][] } }>;
          };
          const coordinates = data.routes?.[0]?.geometry?.coordinates;
          if (data.code !== 'Ok' || !coordinates || coordinates.length < 2) {
            throw new Error('OSRM returned no usable road geometry');
          }

          const roadCoordinates = coordinates.flatMap((coordinate): Coordinate[] => {
            const [lng, lat] = coordinate;
            if (
              typeof lat !== 'number' ||
              typeof lng !== 'number' ||
              !isValidCoordinate(lat, lng)
            ) {
              return [];
            }
            return [[lat, lng]];
          });
          if (roadCoordinates.length < 2) {
            throw new Error('OSRM road geometry contained no valid coordinates');
          }
          if (cancelled) return;

          roadRouteCache.set(cacheKey, roadCoordinates);
          setRoutingFallbackKeys((previous) => {
            const next = new Set(previous);
            next.delete(cacheKey);
            return next;
          });
          setRoadRouteRevision((revision) => revision + 1);
        } catch {
          if (!cancelled) {
            setRoutingFallbackKeys((previous) => new Set(previous).add(cacheKey));
          }
        } finally {
          if (timeoutId !== null) clearTimeout(timeoutId);
          timeoutId = null;
          activeController = null;
        }
      }
    }

    void fetchRoadRoutes();

    return () => {
      cancelled = true;
      if (timeoutId !== null) clearTimeout(timeoutId);
      activeController?.abort();
    };
  }, [shiftMode, visibleTrips, zones]);

  useEffect(() => {
    if (!hasLiveVisibleTrips) {
      setShuttleProgress(0);
      return;
    }
    const timer = window.setInterval(
      () => setShuttleProgress((progress) => (progress + 0.002) % 1),
      100,
    );
    return () => window.clearInterval(timer);
  }, [hasLiveVisibleTrips]);

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    if (!mapReady || !L || !map || !layerGroup) return;

    layerGroup.clearLayers();
    shuttleMarkersRef.current.clear();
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

      L.marker(pos, {
        icon: createPinIcon(L, 'Z', '#00B386', 22),
        zIndexOffset: 200,
      })
        .bindPopup(
          `<div style="min-width:170px;font-family:sans-serif;">
            <div style="font-size:11px;font-weight:700;color:#00A87E;text-transform:uppercase;">Delivery Zone (${escapeHtml(zone.code)})</div>
            <div style="font-size:14px;font-weight:700;color:#0F172A;margin:2px 0;">${escapeHtml(zone.name)}</div>
            ${metaLine}
          </div>`,
        )
        .bindTooltip(`${escapeHtml(zone.name)} (${escapeHtml(zone.code)})`, {
          direction: 'bottom',
        })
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

      L.marker(pos, {
        icon: createPinIcon(L, 'H', '#0F172A'),
        zIndexOffset: 600,
      })
        .bindPopup(
          `<div style="min-width:180px;font-family:sans-serif;">
            <div style="font-size:11px;font-weight:700;color:#2563EB;text-transform:uppercase;">Pickup Hub</div>
            <div style="font-size:14px;font-weight:700;color:#0F172A;margin:2px 0;">${escapeHtml(hub.name)}</div>
            ${addressLine}
            ${supervisorLine}
          </div>`,
        )
        .bindTooltip(escapeHtml(hub.name), { direction: 'top' })
        .addTo(layerGroup);
    });

    visibleTrips.forEach((trip) => {
      const targetZone = zoneMap.get(trip.zoneId);
      if (!targetZone || trip.pickupSequence.length === 0) return;

      const sortedStops = [...trip.pickupSequence].sort((a, b) => a.order - b.order);
      const returnDirection = shiftMode === 'return' || trip.status === 'RETURN_JOURNEY';
      const routePoints = getRoutePoints(trip, targetZone, returnDirection);
      const cacheKey = getRouteCacheKey(routePoints);
      const pathCoords = roadRouteCache.get(cacheKey) ?? routePoints;

      if (pathCoords.length < 2) return;
      boundsPoints.push(...pathCoords);

      const style = getTripStyle(trip.status);
      const companiesList = Array.from(new Set(sortedStops.map((s) => s.companyName))).join(', ');
      const routeLabel = returnDirection
        ? [targetZone.name, ...sortedStops.map((stop) => stop.hubName).reverse()].join(' → ')
        : [...sortedStops.map((stop) => stop.hubName), targetZone.name].join(' → ');

      L.polyline(pathCoords, {
        color: style.color,
        weight: returnDirection || effectiveSelectedTripId === trip.id ? 5 : 3.5,
        opacity: 0.9,
        dashArray: style.dashArray,
      })
        .bindPopup(
          `<div style="min-width:200px;font-family:sans-serif;">
            <div style="font-size:11px;font-weight:700;color:${style.color};text-transform:uppercase;">${escapeHtml(trip.status.replace(/_/g, ' '))}</div>
            <div style="font-size:14px;font-weight:700;color:#0F172A;margin:2px 0;">${escapeHtml(trip.tripCode)} · ${escapeHtml(routeLabel)}</div>
            <div style="font-size:12px;color:#334155;">Companies: <strong>${escapeHtml(companiesList)}</strong></div>
            ${trip.totalPassengers !== undefined ? `<div style="font-size:12px;color:#475569;margin-top:2px;">Riders: ${trip.totalPassengers}${trip.passengerCapacity !== undefined ? `/${trip.passengerCapacity}` : ''}</div>` : ''}
            ${trip.totalTwoWheelers !== undefined ? `<div style="font-size:12px;color:#475569;">2-Wheelers: ${trip.totalTwoWheelers}${trip.twoWheelerCapacity !== undefined ? `/${trip.twoWheelerCapacity} racks` : ''}</div>` : ''}
            ${trip.plannedDistanceKm !== undefined ? `<div style="font-size:12px;color:#475569;">Distance: ${trip.plannedDistanceKm} km${trip.detourPercent !== undefined ? ` (Detour: ${trip.detourPercent}%)` : ''}</div>` : ''}
          </div>`,
        )
        .addTo(layerGroup);

      if (effectiveSelectedTripId === trip.id) {
        sortedStops.forEach((stop) => {
          if (!isValidCoordinate(stop.lat, stop.lng)) return;
          L.marker([stop.lat, stop.lng], {
            icon: createPinIcon(L, String(stop.order), '#2563EB'),
            zIndexOffset: 700,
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

      if (trip.status === 'IN_PROGRESS' || trip.status === 'RETURN_JOURNEY') {
        const shuttle = L.marker(pathCoords[0], {
          icon: createLiveShuttleIcon(L),
          zIndexOffset: 800,
        })
          .bindPopup(liveShuttlePopup(trip, 0))
          .addTo(layerGroup);
        shuttleMarkersRef.current.set(trip.id, shuttle);
      }
    });

    if (boundsPoints.length > 0) {
      map.invalidateSize();
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [44, 44], maxZoom: 13 });
    } else {
      map.invalidateSize();
      map.setView([12.955, 77.675], 12);
    }
  }, [effectiveSelectedTripId, mapReady, roadRouteRevision, shiftMode, visibleTrips, zones, hubs]);

  useEffect(() => {
    if (!mapReady) return;
    const zoneMap = new Map(zones.map((zone) => [zone.id, zone]));
    visibleTrips.forEach((trip) => {
      if (trip.status !== 'IN_PROGRESS' && trip.status !== 'RETURN_JOURNEY') return;
      const zone = zoneMap.get(trip.zoneId);
      const marker = shuttleMarkersRef.current.get(trip.id);
      if (!zone || !marker) return;
      const routePoints = getRoutePoints(
        trip,
        zone,
        shiftMode === 'return' || trip.status === 'RETURN_JOURNEY',
      );
      const cacheKey = getRouteCacheKey(routePoints);
      const pathCoords = roadRouteCache.get(cacheKey) ?? routePoints;
      const position = getPointAlongRoute(pathCoords, shuttleProgress);
      if (!position) return;
      marker.setLatLng(position);
      marker.setPopupContent(liveShuttlePopup(trip, shuttleProgress));
    });
  }, [mapReady, roadRouteRevision, shiftMode, shuttleProgress, visibleTrips, zones]);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/80 px-3.5 py-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
          <span>{compact ? 'Bengaluru Route Map' : 'Bengaluru Live Corridor Map'}</span>
          {!compact && (
            <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-medium text-slate-600">
              {hubs.length} Hubs · {zones.length} Zones · {shiftTrips.length} Trips
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {!compact && (
            <div
              className="inline-flex rounded-full border border-slate-200 bg-white p-0.5 text-[11px] font-semibold shadow-sm"
              role="group"
              aria-label="Route shift"
            >
              <button
                type="button"
                aria-pressed={shiftMode === 'outbound'}
                onClick={() => {
                  setSelectedTripId('ALL');
                  setShiftMode('outbound');
                }}
                className={`rounded-full px-2.5 py-1 ${shiftMode === 'outbound' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                Outbound
              </button>
              <button
                type="button"
                aria-pressed={shiftMode === 'return'}
                onClick={() => {
                  setSelectedTripId('ALL');
                  setShiftMode('return');
                }}
                className={`rounded-full px-2.5 py-1 ${shiftMode === 'return' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                Return Shift
              </button>
            </div>
          )}

          <div
            className="inline-flex rounded-full border border-slate-200 bg-white p-0.5 text-[11px] font-semibold shadow-sm"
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

          {!compact && shiftTrips.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="corridor-trip-filter" className="sr-only">
                Route View
              </label>
              <select
                id="corridor-trip-filter"
                value={selectedTripId}
                onChange={(e) => setSelectedTripId(e.target.value)}
                className="max-w-56 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 shadow-sm focus:border-teal-600 focus:outline-none"
              >
                <option value="ALL">
                  {shiftMode === 'return' ? 'All Return-Pooled' : 'All Active Corridors'} (
                  {shiftTrips.length})
                </option>
                {shiftTrips.map((trip) => (
                  <option key={trip.id} value={trip.id}>
                    {trip.tripCode} ({trip.totalPassengers ?? '—'} riders ·{' '}
                    {trip.status.replace(/_/g, ' ')})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {selectedTrip && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 bg-blue-50/70 px-4 py-2 text-xs text-slate-700">
          <div>
            <span className="font-bold text-blue-900">{selectedTrip.tripCode}:</span>{' '}
            {shiftMode === 'return' || selectedTrip.status === 'RETURN_JOURNEY'
              ? [
                  zones.find((zone) => zone.id === selectedTrip.zoneId)?.name ?? 'Zone',
                  ...selectedTrip.pickupSequence
                    .slice()
                    .sort((a, b) => b.order - a.order)
                    .map((stop) => stop.hubName),
                ].join(' → ')
              : [
                  ...selectedTrip.pickupSequence
                    .slice()
                    .sort((a, b) => a.order - b.order)
                    .map((stop) => `${stop.order}. ${stop.hubName} (${stop.passengers})`),
                  zones.find((zone) => zone.id === selectedTrip.zoneId)?.name ?? 'Zone',
                ].join(' → ')}
          </div>
          {selectedTrip.plannedDistanceKm !== undefined && (
            <span className="font-semibold text-blue-800">
              {selectedTrip.plannedDistanceKm} km · {selectedTrip.detourPercent ?? 0}% detour
            </span>
          )}
        </div>
      )}

      <div
        ref={containerRef}
        className={`relative z-0 w-full ${mapHeightClassName}`}
        aria-label="Bengaluru Hub and Delivery Zone Corridor Map"
      />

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
        {shiftMode === 'return' && (
          <span className="text-slate-500">Showing return-pooled trips in reverse direction</span>
        )}
        {visibleRoutingFallbackCount > 0 && (
          <span className="text-amber-700">
            Road directions unavailable for {visibleRoutingFallbackCount} route(s); straight-line
            fallback shown
          </span>
        )}
      </div>
    </div>
  );
}
