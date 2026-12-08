export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_KM = 6371;
const ROAD_FACTOR = 1.28; // Bengaluru urban arterial road factor over straight-line Haversine
const AVG_SPEED_KMPH = 22; // Bengaluru shift-hour average speed

export function isValidCoordinate(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function estimateRoadKm(a: LatLng, b: LatLng): number {
  return Number((haversineKm(a, b) * ROAD_FACTOR).toFixed(2));
}

export function estimateTravelMins(distanceKm: number): number {
  if (distanceKm <= 0) return 0;
  return Math.max(1, Math.round((distanceKm / AVG_SPEED_KMPH) * 60));
}

export function getCachedSegmentMetrics(
  a: LatLng,
  b: LatLng,
): { distanceKm: number; durationMins: number } {
  const distanceKm = estimateRoadKm(a, b);
  return { distanceKm, durationMins: estimateTravelMins(distanceKm) };
}

/**
 * Orders pickup hubs starting from the farthest hub from the zone centroid,
 * greedily visiting the nearest remaining hub toward the destination zone.
 */
export function orderPickupsNearestNeighbour<T extends LatLng>(
  points: T[],
  zoneCenter: LatLng,
): T[] {
  if (points.length <= 1) return [...points];
  const remaining = [...points];
  let startIdx = 0;
  let maxDist = -1;
  for (let i = 0; i < remaining.length; i++) {
    const d = haversineKm(remaining[i], zoneCenter);
    if (d > maxDist) {
      maxDist = d;
      startIdx = i;
    }
  }
  const ordered: T[] = [remaining.splice(startIdx, 1)[0]];
  while (remaining.length > 0) {
    const current = ordered[ordered.length - 1];
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineKm(current, remaining[i]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }
  return ordered;
}
