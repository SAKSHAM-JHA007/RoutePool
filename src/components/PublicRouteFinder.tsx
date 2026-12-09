'use client';

import { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Info } from 'lucide-react';
import { CorridorMap, type MapTrip, type MapZone } from './CorridorMap';

export function PublicRouteFinder() {
  const [hub, setHub] = useState('Whitefield EPIP Hub, Bengaluru');
  const [zone, setZone] = useState('Koramangala Blocks 1-4');
  const [result, setResult] = useState<{
    corridorsCount: number;
    estimatedPerRiderInr: number | null;
    estimatedDistanceKm: number | null;
    zoneName: string;
    available: boolean;
    hubLat?: number;
    hubLng?: number;
    zoneId?: string;
    zoneCode?: string;
    zoneLat?: number;
    zoneLng?: number;
    zoneRadiusKm?: number;
    requestedHub?: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/public/route-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hub, zone }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Could not check corridor');
        return;
      }
      setResult({ ...data, requestedHub: hub.trim() });
    } catch {
      setError('Network error while checking route preview');
    } finally {
      setLoading(false);
    }
  }

  const previewMapZones = useMemo<MapZone[]>(() => {
    if (
      !result?.available ||
      !result.zoneId ||
      !result.zoneCode ||
      result.zoneLat === undefined ||
      result.zoneLng === undefined
    ) {
      return [];
    }
    return [
      {
        id: result.zoneId,
        code: result.zoneCode,
        name: result.zoneName,
        centroidLat: result.zoneLat,
        centroidLng: result.zoneLng,
        radiusKm: result.zoneRadiusKm,
      },
    ];
  }, [result]);
  const previewMapTrips = useMemo<MapTrip[]>(() => {
    if (
      !result?.available ||
      result.hubLat === undefined ||
      result.hubLng === undefined ||
      !result.zoneId ||
      result.zoneLat === undefined ||
      result.zoneLng === undefined
    ) {
      return [];
    }
    return [
      {
        id: `public-preview-${result.zoneId}`,
        tripCode: 'Route Preview',
        zoneId: result.zoneId,
        status: 'PROPOSED',
        plannedDistanceKm: result.estimatedDistanceKm ?? undefined,
        pickupSequence: [
          {
            order: 1,
            hubName: result.requestedHub || 'Bengaluru pickup reference',
            companyName: 'Requested route',
            lat: result.hubLat,
            lng: result.hubLng,
          },
        ],
      },
    ];
  }, [result]);
  const noMapHubs = useMemo(() => [], []);

  return (
    <form onSubmit={handleSubmit} className="flex max-w-lg flex-col gap-3">
      {/* Rapido-style connected pickup -> drop route inputs */}
      <div className="relative flex flex-col gap-2.5 pl-6">
        <span
          aria-hidden="true"
          className="absolute left-2 top-5 bottom-5 w-px border-l-2 border-dashed border-slate-300"
        />
        <span
          aria-hidden="true"
          className="absolute left-[3px] top-4 h-3 w-3 rounded-full border-2 border-secondary bg-white"
        />
        <span
          aria-hidden="true"
          className="absolute left-[3px] bottom-4 h-3 w-3 rounded-sm bg-primary"
        />

        <label className="block">
          <span className="sr-only">Company Hub or Depot</span>
          <input
            type="text"
            value={hub}
            onChange={(e) => setHub(e.target.value)}
            placeholder="Enter Pickup Hub Location"
            required
            className="rp-input w-full py-3.5"
          />
        </label>

        <label className="block">
          <span className="sr-only">Delivery Zone</span>
          <input
            type="text"
            value={zone}
            onChange={(e) => setZone(e.target.value)}
            placeholder="Enter Drop Zone (e.g. Koramangala, HSR, Bellandur)"
            required
            className="rp-input w-full py-3.5"
          />
        </label>
      </div>

      <button
        type="submit"
        disabled={loading}
        className="rp-btn mt-1 inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-7 py-4 text-base font-semibold text-white shadow-sm hover:bg-primary-container disabled:opacity-60"
      >
        <span>{loading ? 'Checking Corridors...' : 'Find Shared Route'}</span>
        <ArrowRight className="h-4 w-4 text-[#00C896]" aria-hidden="true" />
      </button>

      {error && (
        <div className="rp-toast-enter rounded-xl bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {result && result.available && (
        <div className="rp-toast-enter flex items-center justify-between gap-3 rounded-xl bg-emerald-50 px-4 py-3 text-emerald-900">
          <div className="flex items-center gap-2 text-xs font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>
              {result.corridorsCount} active corridor(s) to {result.zoneName} (
              {result.estimatedDistanceKm} km)
            </span>
          </div>
          <span className="text-sm font-bold tabular-nums">
            ~₹{result.estimatedPerRiderInr}/rider
          </span>
        </div>
      )}

      {result?.available && previewMapZones.length > 0 && previewMapTrips.length > 0 && (
        <CorridorMap compact zones={previewMapZones} hubs={noMapHubs} trips={previewMapTrips} />
      )}

      {result && !result.available && (
        <div className="rp-toast-enter flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
          <Info className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <span>
            No canonical Bengaluru zone matched &ldquo;{result.zoneName}&rdquo;. Try Koramangala,
            HSR, Bellandur, or Whitefield.
          </span>
        </div>
      )}
    </form>
  );
}
