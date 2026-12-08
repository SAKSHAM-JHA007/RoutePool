import { allocateTripCosts } from './billing';
import {
  estimateTravelMins,
  getCachedSegmentMetrics,
  haversineKm,
  orderPickupsNearestNeighbour,
} from './geo';
import type {
  BaselineCost,
  Company,
  DeliveryDemand,
  DeliveryZone,
  Hub,
  MatchingCheckResult,
  MatchingSettings,
  PickupStop,
  Trip,
  TripAllocation,
  VehicleType,
} from './types';

export interface MatchingRunResult {
  createdTrips: Trip[];
  createdAllocations: TripAllocation[];
  matchedDemandIds: string[];
  excludedDemands: Array<{ demandId: string; reason: string }>;
}

function overlapMinutes(
  aStartIso: string,
  aEndIso: string,
  bStartIso: string,
  bEndIso: string,
): number {
  const start = Math.max(new Date(aStartIso).getTime(), new Date(bStartIso).getTime());
  const end = Math.min(new Date(aEndIso).getTime(), new Date(bEndIso).getTime());
  return Math.floor((end - start) / 60_000);
}

function areZonesCompatible(zoneA: DeliveryZone, zoneB: DeliveryZone): boolean {
  if (zoneA.id === zoneB.id) return true;
  return (
    zoneA.adjacentZoneCodes.includes(zoneB.code) || zoneB.adjacentZoneCodes.includes(zoneA.code)
  );
}

function findSmallestFittingVehicleType(
  vehicleTypes: VehicleType[],
  passengers: number,
  twoWheelers: number,
): VehicleType | null {
  const sorted = [...vehicleTypes].sort((a, b) => a.passengerCapacity - b.passengerCapacity);
  return (
    sorted.find(
      (vt) => vt.passengerCapacity >= passengers && vt.twoWheelerCapacity >= twoWheelers,
    ) ?? null
  );
}

function getBaselinePerPassengerPaise(
  baselines: BaselineCost[],
  companyId: string,
  zoneId: string,
  passengers: number,
): number | null {
  const b =
    baselines.find((item) => item.companyId === companyId && item.zoneId === zoneId) ??
    baselines.find((item) => item.companyId === companyId && item.zoneId === null);
  if (!b) return null;
  if (b.costPerPassengerPaise !== null) return b.costPerPassengerPaise;
  if (b.costPerTripPaise !== null) return Math.round(b.costPerTripPaise / Math.max(1, passengers));
  return null;
}

export function buildClusterRouteMetrics(params: {
  demands: DeliveryDemand[];
  hubById: Map<string, Hub>;
  companyById: Map<string, Company>;
  zone: DeliveryZone;
  vehicleType: VehicleType;
  windowStartIso: string;
  minPickupOverlapMins: number;
  minCompanyChargePaise: number;
}) {
  const {
    demands,
    hubById,
    companyById,
    zone,
    vehicleType,
    windowStartIso,
    minPickupOverlapMins,
    minCompanyChargePaise,
  } = params;

  const ordered = orderPickupsNearestNeighbour(
    demands.map((d) => ({ demand: d, ...hubById.get(d.hubId)! })),
    { lat: zone.centroidLat, lng: zone.centroidLng },
  );

  // Pairwise max distance between any two hubs in cluster
  let maxHubDistKm = 0;
  for (let a = 0; a < ordered.length; a++) {
    for (let b = a + 1; b < ordered.length; b++) {
      maxHubDistKm = Math.max(maxHubDistKm, haversineKm(ordered[a], ordered[b]));
    }
  }

  let plannedDistanceKm = 0;
  let totalDurationMins = 0;
  let elapsedMins = 0;
  const startMs = new Date(windowStartIso).getTime();
  const pickupSequence: PickupStop[] = [];
  let allStopsWithinWindow = true;

  for (let k = 0; k < ordered.length; k++) {
    const stop = ordered[k];
    const company = companyById.get(stop.demand.companyId)!;
    const scheduledIso = new Date(startMs + elapsedMins * 60_000).toISOString();
    if (scheduledIso > stop.demand.latestPickupUtc) {
      allStopsWithinWindow = false;
    }
    pickupSequence.push({
      order: k + 1,
      hubId: stop.id,
      hubName: stop.name,
      companyId: company.id,
      companyName: company.tradeName,
      passengers: stop.demand.passengerCount,
      scheduledTimeUtc: scheduledIso,
      lat: stop.lat,
      lng: stop.lng,
    });
    if (k < ordered.length - 1) {
      const seg = getCachedSegmentMetrics(stop, ordered[k + 1]);
      plannedDistanceKm += seg.distanceKm;
      totalDurationMins += seg.durationMins + vehicleType.dwellBufferMins;
      elapsedMins += seg.durationMins + vehicleType.dwellBufferMins;
    }
  }

  const lastToZone = getCachedSegmentMetrics(ordered[ordered.length - 1], {
    lat: zone.centroidLat,
    lng: zone.centroidLng,
  });
  plannedDistanceKm = Number((plannedDistanceKm + lastToZone.distanceKm).toFixed(2));
  totalDurationMins += lastToZone.durationMins;

  const directKm = getCachedSegmentMetrics(ordered[0], {
    lat: zone.centroidLat,
    lng: zone.centroidLng,
  }).distanceKm;
  const detourKm = Math.max(0, plannedDistanceKm - directKm);
  const detourPercent = directKm > 0 ? Number(((detourKm / directKm) * 100).toFixed(1)) : 0;
  const detourMins = estimateTravelMins(detourKm);

  const returnDemands = demands.filter((d) => d.returnEarliestUtc && d.returnLatestUtc);
  let returnPooled = false;
  let returnStartUtc: string | null = null;
  let returnEndUtc: string | null = null;
  let returnEmptyCostPaise = 0;

  if (returnDemands.length === demands.length) {
    let rStart = returnDemands[0].returnEarliestUtc!;
    let rEnd = returnDemands[0].returnLatestUtc!;
    let compatible = true;
    for (const rd of returnDemands.slice(1)) {
      if (
        overlapMinutes(rStart, rEnd, rd.returnEarliestUtc!, rd.returnLatestUtc!) <
        minPickupOverlapMins
      ) {
        compatible = false;
        break;
      }
      rStart = new Date(
        Math.max(new Date(rStart).getTime(), new Date(rd.returnEarliestUtc!).getTime()),
      ).toISOString();
      rEnd = new Date(
        Math.min(new Date(rEnd).getTime(), new Date(rd.returnLatestUtc!).getTime()),
      ).toISOString();
    }
    if (compatible) {
      returnPooled = true;
      returnStartUtc = rStart;
      returnEndUtc = new Date(
        new Date(rStart).getTime() + totalDurationMins * 60_000,
      ).toISOString();
    }
  }

  if (!returnPooled) {
    returnEmptyCostPaise = Math.round(directKm * 0.5 * vehicleType.baseCostPerKmPaise);
  }

  const estimatedTotalCostPaise =
    Math.round(plannedDistanceKm * vehicleType.baseCostPerKmPaise) + returnEmptyCostPaise;

  const splitRows = allocateTripCosts(
    estimatedTotalCostPaise,
    ordered.map((stop) => ({
      companyId: stop.demand.companyId,
      demandId: stop.demand.id,
      passengers: stop.demand.passengerCount,
      distanceKm: getCachedSegmentMetrics(stop, {
        lat: zone.centroidLat,
        lng: zone.centroidLng,
      }).distanceKm,
    })),
    minCompanyChargePaise,
  );

  return {
    ordered,
    maxHubDistKm,
    plannedDistanceKm,
    totalDurationMins,
    detourPercent,
    detourMins,
    allStopsWithinWindow,
    pickupSequence,
    returnPooled,
    returnStartUtc,
    returnEndUtc,
    returnEmptyCostPaise,
    estimatedTotalCostPaise,
    splitRows,
  };
}

/**
 * Deterministic rule-based matching engine (PRD Section 7).
 * Idempotent: inspects only PENDING/UNDER_REVIEW demands without an active non-rejected allocation.
 */
export function runRuleBasedMatching(params: {
  demands: DeliveryDemand[];
  companies: Company[];
  hubs: Hub[];
  zones: DeliveryZone[];
  vehicleTypes: VehicleType[];
  baselines: BaselineCost[];
  existingTrips: Trip[];
  existingAllocations: TripAllocation[];
  settings: MatchingSettings;
  nowIso?: string;
}): MatchingRunResult {
  const {
    demands,
    companies,
    hubs,
    zones,
    vehicleTypes,
    baselines,
    existingTrips,
    existingAllocations,
    settings,
    nowIso = new Date().toISOString(),
  } = params;

  const companyById = new Map(companies.map((c) => [c.id, c]));
  const hubById = new Map(hubs.map((h) => [h.id, h]));
  const zoneById = new Map(zones.map((z) => [z.id, z]));
  const cancelledTripIds = new Set(
    existingTrips.filter((t) => t.status === 'CANCELLED').map((t) => t.id),
  );
  const activeAllocatedDemandIds = new Set(
    existingAllocations
      .filter((a) => a.confirmStatus !== 'REJECTED' && !cancelledTripIds.has(a.tripId))
      .map((a) => a.demandId),
  );

  const excludedDemands: Array<{ demandId: string; reason: string }> = [];
  const eligibleDemands: DeliveryDemand[] = [];

  for (const demand of demands) {
    if (demand.status !== 'PENDING' && demand.status !== 'UNDER_REVIEW') continue;
    if (activeAllocatedDemandIds.has(demand.id)) continue;

    const company = companyById.get(demand.companyId);
    if (!company || company.status !== 'APPROVED') {
      excludedDemands.push({
        demandId: demand.id,
        reason: `Company status is ${company?.status ?? 'UNKNOWN'} (must be APPROVED)`,
      });
      continue;
    }

    if (!hubById.has(demand.hubId) || !zoneById.has(demand.zoneId)) {
      excludedDemands.push({ demandId: demand.id, reason: 'Missing hub or delivery zone' });
      continue;
    }

    if (
      demand.twoWheelerCount > 0 &&
      !vehicleTypes.some(
        (vt) =>
          vt.passengerCapacity >= demand.passengerCount &&
          vt.twoWheelerCapacity >= demand.twoWheelerCount,
      )
    ) {
      excludedDemands.push({
        demandId: demand.id,
        reason: 'Two-wheeler capacity not available in any configured vehicle type',
      });
      continue;
    }

    eligibleDemands.push(demand);
  }

  eligibleDemands.sort((a, b) => {
    if (a.shiftDate !== b.shiftDate) return a.shiftDate.localeCompare(b.shiftDate);
    return a.earliestPickupUtc.localeCompare(b.earliestPickupUtc);
  });

  const usedDemandIds = new Set<string>();
  const createdTrips: Trip[] = [];
  const createdAllocations: TripAllocation[] = [];
  const matchedDemandIds: string[] = [];
  let tripCounter = existingTrips.length;

  for (let i = 0; i < eligibleDemands.length; i++) {
    const seed = eligibleDemands[i];
    if (usedDemandIds.has(seed.id)) continue;

    const seedZone = zoneById.get(seed.zoneId)!;
    const cluster: DeliveryDemand[] = [seed];
    let windowStart = seed.earliestPickupUtc;
    let windowEnd = seed.latestPickupUtc;

    for (let j = i + 1; j < eligibleDemands.length; j++) {
      const cand = eligibleDemands[j];
      if (usedDemandIds.has(cand.id)) continue;
      if (cand.shiftDate !== seed.shiftDate) continue;

      const candZone = zoneById.get(cand.zoneId)!;
      if (!areZonesCompatible(seedZone, candZone)) continue;

      const overlap = overlapMinutes(
        windowStart,
        windowEnd,
        cand.earliestPickupUtc,
        cand.latestPickupUtc,
      );
      if (overlap < settings.minPickupOverlapMins) continue;

      const trialDemands = [...cluster, cand];
      const totalPax = trialDemands.reduce((s, d) => s + d.passengerCount, 0);
      const totalBikes = trialDemands.reduce((s, d) => s + d.twoWheelerCount, 0);

      const fitVehicle = findSmallestFittingVehicleType(vehicleTypes, totalPax, totalBikes);
      if (!fitVehicle) continue;

      const nextWindowStart = new Date(
        Math.max(new Date(windowStart).getTime(), new Date(cand.earliestPickupUtc).getTime()),
      ).toISOString();
      const nextWindowEnd = new Date(
        Math.min(new Date(windowEnd).getTime(), new Date(cand.latestPickupUtc).getTime()),
      ).toISOString();

      const metrics = buildClusterRouteMetrics({
        demands: trialDemands,
        hubById,
        companyById,
        zone: seedZone,
        vehicleType: fitVehicle,
        windowStartIso: nextWindowStart,
        minPickupOverlapMins: settings.minPickupOverlapMins,
        minCompanyChargePaise: settings.minCompanyChargePaise,
      });

      if (!metrics.allStopsWithinWindow) continue;

      const proximityOk = metrics.maxHubDistKm <= settings.maxHubDistanceKm;
      const detourOk =
        metrics.detourPercent <= settings.maxDetourPercent &&
        metrics.detourMins <= settings.maxDetourMins;
      if (!proximityOk && !detourOk) continue;

      // Check 8: Actual per-company split (including returnEmptyCost & minCharge) vs baseline
      const allBelowBaseline = trialDemands.every((d) => {
        const baselinePax = getBaselinePerPassengerPaise(
          baselines,
          d.companyId,
          d.zoneId,
          d.passengerCount,
        );
        if (baselinePax === null) return true;
        const allocRow = metrics.splitRows.find((r) => r.demandId === d.id);
        const actualPerPax = Math.round(
          (allocRow?.allocatedCostPaise ?? metrics.estimatedTotalCostPaise) / d.passengerCount,
        );
        return actualPerPax <= baselinePax;
      });
      if (!allBelowBaseline) continue;

      cluster.push(cand);
      windowStart = nextWindowStart;
      windowEnd = nextWindowEnd;
    }

    if (cluster.length < 2) {
      excludedDemands.push({
        demandId: seed.id,
        reason: 'No compatible co-rider demand found in same/adjacent zone and time window',
      });
      continue;
    }

    const totalPassengers = cluster.reduce((s, d) => s + d.passengerCount, 0);
    const totalTwoWheelers = cluster.reduce((s, d) => s + d.twoWheelerCount, 0);
    const vehicleType = findSmallestFittingVehicleType(
      vehicleTypes,
      totalPassengers,
      totalTwoWheelers,
    )!;

    const metrics = buildClusterRouteMetrics({
      demands: cluster,
      hubById,
      companyById,
      zone: seedZone,
      vehicleType,
      windowStartIso: windowStart,
      minPickupOverlapMins: settings.minPickupOverlapMins,
      minCompanyChargePaise: settings.minCompanyChargePaise,
    });

    const overlapMins = overlapMinutes(windowStart, windowEnd, windowStart, windowEnd);
    const matchingChecks: MatchingCheckResult[] = [
      { name: 'Zone Compatibility', passed: true, detail: `${seedZone.code} (${seedZone.name})` },
      {
        name: 'Pickup Window Overlap',
        passed: true,
        detail: `${overlapMins} mins (>= ${settings.minPickupOverlapMins}m)`,
      },
      {
        name: 'Hub Proximity / Detour',
        passed: true,
        detail: `Max hub gap ${metrics.maxHubDistKm.toFixed(1)} km · Detour ${metrics.detourPercent}% (${metrics.detourMins}m)`,
      },
      {
        name: 'Vehicle Capacity',
        passed: true,
        detail: `${totalPassengers}/${vehicleType.passengerCapacity} seats (${vehicleType.name})`,
      },
      {
        name: 'Two-Wheeler Support',
        passed: true,
        detail: `${totalTwoWheelers}/${vehicleType.twoWheelerCapacity} bike slots`,
      },
      {
        name: 'Return Window Check',
        passed: true,
        detail: metrics.returnPooled ? 'Pooled return leg matched' : 'Separate/empty return costed',
      },
      { name: 'Company Standing', passed: true, detail: 'All participating companies APPROVED' },
      {
        name: 'Baseline Cost Guard',
        passed: true,
        detail: `Est ₹${Math.round(metrics.estimatedTotalCostPaise / totalPassengers / 100)}/rider <= baseline`,
      },
    ];

    tripCounter += 1;
    const tripId = `trip-${crypto.randomUUID().slice(0, 8)}`;
    const tripCode = `RP-BLR-${100 + tripCounter}`;

    const trip: Trip = {
      id: tripId,
      tripCode,
      zoneId: seedZone.id,
      vehicleTypeId: vehicleType.id,
      vehicleId: null,
      driverId: null,
      shiftDate: seed.shiftDate,
      status: 'PROPOSED',
      totalPassengers,
      totalTwoWheelers,
      plannedDistanceKm: metrics.plannedDistanceKm,
      detourPercent: metrics.detourPercent,
      estimatedTotalCostPaise: metrics.estimatedTotalCostPaise,
      outboundStartUtc: windowStart,
      outboundEndUtc: new Date(
        new Date(windowStart).getTime() + metrics.totalDurationMins * 60_000,
      ).toISOString(),
      returnPooled: metrics.returnPooled,
      returnEmptyCostPaise: metrics.returnEmptyCostPaise,
      returnStartUtc: metrics.returnStartUtc,
      returnEndUtc: metrics.returnEndUtc,
      pickupSequence: metrics.pickupSequence,
      matchingChecks,
      confirmationDeadlineUtc: null,
      adminApproved: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    for (const row of metrics.splitRows) {
      const demand = cluster.find((d) => d.id === row.demandId)!;
      const company = companyById.get(row.companyId)!;
      createdAllocations.push({
        id: `alloc-${crypto.randomUUID().slice(0, 8)}`,
        tripId,
        companyId: row.companyId,
        demandId: row.demandId,
        allocatedPassengers: demand.passengerCount,
        allocatedTwoWheelers: demand.twoWheelerCount,
        passengerKm: row.passengerKm,
        allocatedCostPaise: row.allocatedCostPaise,
        allocationFormula: {
          model: company.billingModel,
          shareRatio: row.shareRatio,
          totalTripCostPaise: metrics.estimatedTotalCostPaise,
          minChargeApplied: row.minChargeApplied,
        },
        confirmStatus: 'PENDING',
        confirmedAt: null,
        rejectionReason: null,
      });
      usedDemandIds.add(demand.id);
      matchedDemandIds.push(demand.id);
    }

    createdTrips.push(trip);
  }

  return {
    createdTrips,
    createdAllocations,
    matchedDemandIds,
    excludedDemands,
  };
}
