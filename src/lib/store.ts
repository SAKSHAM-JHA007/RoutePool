import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  aggregateSavings,
  buildCompanyInvoice,
  computeSavingsForAllocation,
  type SavingsSummary,
} from './billing';
import { DEMO_ACCOUNTS } from './demo-accounts';
import { estimateRoadKm, isValidCoordinate } from './geo';
import { buildClusterRouteMetrics, runRuleBasedMatching } from './matching';
import { createSeedState } from './seed-data';
import { isDemandAfterCutoff, isPastDateIst, isValidYmdDate } from './time';
import {
  assertDriverAssignable,
  assertLegalTransition,
  assertVehicleAssignable,
} from './trip-state';
import type {
  BaselineCost,
  BaselineSource,
  Company,
  CompanyStatus,
  DeliveryDemand,
  DeliveryZone,
  Hub,
  Invoice,
  MatchingSettings,
  OutboxEvent,
  RoutePoolState,
  Trip,
  TripPassenger,
  TripStatus,
  Vehicle,
} from './types';

const globalForStore = globalThis as typeof globalThis & {
  __routePoolMemState?: Map<string, RoutePoolState>;
};

function getMemCache(): Map<string, RoutePoolState> {
  if (!globalForStore.__routePoolMemState) {
    globalForStore.__routePoolMemState = new Map();
  }
  return globalForStore.__routePoolMemState;
}

export function getStateFilePath(): string {
  if (process.env.ROUTEPOOL_STATE_FILE) {
    return process.env.ROUTEPOOL_STATE_FILE;
  }
  if (process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), 'routepool-state.json');
  }
  return path.resolve(process.cwd(), 'data', 'routepool-state.json');
}

function isReadOnlyFsError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return code === 'EROFS' || code === 'EACCES' || code === 'EPERM';
}

export function readState(): RoutePoolState {
  const filePath = getStateFilePath();
  if (fs.existsSync(filePath)) {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as RoutePoolState;
    if (!Array.isArray(parsed.deliveryPartners)) {
      parsed.deliveryPartners = createSeedState().deliveryPartners;
    }
    return parsed;
  }
  if (!process.env.ROUTEPOOL_STATE_FILE) {
    const cached = getMemCache().get(filePath);
    if (cached) {
      return structuredClone(cached);
    }
  }
  const seed = createSeedState();
  writeState(seed);
  return seed;
}

export function writeState(state: RoutePoolState): void {
  const filePath = getStateFilePath();
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (error) {
    if (!process.env.ROUTEPOOL_STATE_FILE && isReadOnlyFsError(error)) {
      // ponytail: fallback to per-instance memory when serverless filesystem is read-only; upgrade to Postgres via DATABASE_URL for multi-instance persistence.
      getMemCache().set(filePath, structuredClone(state));
      return;
    }
    throw error;
  }
}

export function resetDemoState(): RoutePoolState {
  const seed = createSeedState();
  writeState(seed);
  return seed;
}

export function mutateState<T>(mutator: (state: RoutePoolState) => T): T {
  const state = readState();
  const result = mutator(state);
  writeState(state);
  return result;
}

function addAudit(
  state: RoutePoolState,
  params: {
    companyId: string | null;
    actorUsername: string;
    action: string;
    entityType: string;
    entityId: string;
    reason?: string | null;
  },
): void {
  state.auditLogs.unshift({
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    companyId: params.companyId,
    actorUsername: params.actorUsername,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    reason: params.reason ?? null,
    createdAt: new Date().toISOString(),
  });
}

function addOutbox(
  state: RoutePoolState,
  params: {
    eventType: string;
    companyId: string | null;
    aggregateId: string;
    payload: Record<string, unknown>;
  },
): void {
  state.outboxEvents.unshift({
    id: `out-${crypto.randomUUID().slice(0, 8)}`,
    eventType: params.eventType,
    companyId: params.companyId,
    aggregateId: params.aggregateId,
    payload: params.payload,
    status: 'PENDING',
    retryCount: 0,
    lastError: 'Email/n8n delivery deferred per DECISIONS.md',
    createdAt: new Date().toISOString(),
  });
}

function ensureApprovedCompany(state: RoutePoolState, companyId: string): Company {
  const company = state.companies.find((c) => c.id === companyId);
  if (!company) throw new Error('Company not found');
  if (company.status !== 'APPROVED') {
    throw new Error(`Company account is ${company.status}; approval is required for operations`);
  }
  return company;
}

function assertTripCompaniesApproved(state: RoutePoolState, tripId: string): void {
  const activeAllocs = state.allocations.filter(
    (a) => a.tripId === tripId && a.confirmStatus !== 'REJECTED',
  );
  for (const alloc of activeAllocs) {
    ensureApprovedCompany(state, alloc.companyId);
  }
}

function calculatePoolingImpact(
  trips: Array<Pick<Trip, 'totalPassengers' | 'totalTwoWheelers' | 'plannedDistanceKm'>>,
) {
  const soloVehiclesRemoved = trips.reduce(
    (total, trip) => total + Math.max(0, trip.totalPassengers - 1),
    0,
  );
  const twoWheelerKm = trips.reduce((total, trip) => {
    const removedSoloVehicles = Math.max(0, trip.totalPassengers - 1);
    const avoidedTwoWheelers = Math.min(trip.totalTwoWheelers, removedSoloVehicles);
    return total + avoidedTwoWheelers * trip.plannedDistanceKm;
  }, 0);
  const carKm = trips.reduce((total, trip) => {
    const removedSoloVehicles = Math.max(0, trip.totalPassengers - 1);
    const avoidedTwoWheelers = Math.min(trip.totalTwoWheelers, removedSoloVehicles);
    return total + (removedSoloVehicles - avoidedTwoWheelers) * trip.plannedDistanceKm;
  }, 0);

  return {
    soloVehiclesRemoved,
    estimatedCo2SavedKg: Number((twoWheelerKm * 0.057 + carKm * 0.192).toFixed(1)),
  };
}

export function maskPhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '******';
  return `+91-${digits.slice(-10, -8) || '98'}***-***${digits.slice(-2)}`;
}

export function isPassengerMaskedByRetention(
  createdAtIso: string,
  now: Date = new Date(),
): boolean {
  const ageDays = (now.getTime() - new Date(createdAtIso).getTime()) / 86_400_000;
  return ageDays > 30;
}

function revalidateTripAfterAllocationChange(
  state: RoutePoolState,
  trip: Trip,
  actorUsername: string,
  nowIso: string,
): void {
  const survivingAllocs = state.allocations.filter(
    (a) => a.tripId === trip.id && a.confirmStatus !== 'REJECTED',
  );

  if (survivingAllocs.length < 2) {
    // Pool is no longer feasible (< 2 participants) -> cancel trip cleanly and return surviving demands to PENDING
    const prev = trip.status;
    trip.status = 'CANCELLED';
    trip.adminApproved = false;
    trip.totalPassengers = 0;
    trip.updatedAt = nowIso;

    for (const alloc of survivingAllocs) {
      alloc.confirmStatus = 'REJECTED';
      alloc.rejectionReason = 'Pool cancelled after co-tenant withdrawal';
      const demand = state.demands.find((d) => d.id === alloc.demandId);
      if (demand && demand.status !== 'CANCELLED') {
        demand.status = 'PENDING';
        demand.updatedAt = nowIso;
      }
    }

    state.tripEvents.unshift({
      id: `evt-${crypto.randomUUID().slice(0, 8)}`,
      tripId: trip.id,
      actorUsername,
      fromStatus: prev,
      toStatus: 'CANCELLED',
      note: 'Pool cancelled after participant withdrawal (< 2 participants remaining); surviving demands returned to PENDING',
      occurredAt: nowIso,
    });
    return;
  }

  // Recompute route metrics, distance, cost, and split across surviving allocations
  const zone = state.zones.find((z) => z.id === trip.zoneId);
  const vehicleType = state.vehicleTypes.find((vt) => vt.id === trip.vehicleTypeId);
  const companyById = new Map(state.companies.map((c) => [c.id, c]));
  const hubById = new Map(state.hubs.map((h) => [h.id, h]));

  const survivingDemands = survivingAllocs
    .map((a) => {
      const demand = state.demands.find((d) => d.id === a.demandId);
      return demand ? { ...demand, passengerCount: a.allocatedPassengers } : null;
    })
    .filter((d): d is DeliveryDemand => d !== null);

  if (zone && vehicleType && survivingDemands.length === survivingAllocs.length) {
    const metrics = buildClusterRouteMetrics({
      demands: survivingDemands,
      hubById,
      companyById,
      zone,
      vehicleType,
      windowStartIso: trip.outboundStartUtc,
      minPickupOverlapMins: state.settings.minPickupOverlapMins,
      minCompanyChargePaise: state.settings.minCompanyChargePaise,
    });

    trip.pickupSequence = metrics.pickupSequence;
    trip.plannedDistanceKm = metrics.plannedDistanceKm;
    trip.detourPercent = metrics.detourPercent;
    trip.returnEmptyCostPaise = metrics.returnEmptyCostPaise;
    trip.estimatedTotalCostPaise = metrics.estimatedTotalCostPaise;
    trip.totalPassengers = survivingAllocs.reduce((s, a) => s + a.allocatedPassengers, 0);
    trip.updatedAt = nowIso;

    for (const row of metrics.splitRows) {
      const target = survivingAllocs.find((a) => a.demandId === row.demandId);
      if (target) {
        target.allocatedCostPaise = row.allocatedCostPaise;
        target.passengerKm = row.passengerKm;
        target.allocationFormula = {
          ...target.allocationFormula,
          shareRatio: row.shareRatio,
          totalTripCostPaise: metrics.estimatedTotalCostPaise,
          minChargeApplied: row.minChargeApplied,
        };
        // Reset already-confirmed co-tenants back to PENDING so they approve the updated price
        if (target.confirmStatus === 'CONFIRMED') {
          target.confirmStatus = 'PENDING';
          target.confirmedAt = null;
          const d = state.demands.find((dem) => dem.id === target.demandId);
          if (d) d.status = 'PROPOSED';
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Scoped Overview Queries (Strict Tenant Isolation & Real Computed Metrics)
// ---------------------------------------------------------------------------

export function getPublicMetrics() {
  const state = readState();
  const approvedCompanies = state.companies.filter((c) => c.status === 'APPROVED').length;
  const activeHubs = state.hubs.filter((h) => h.isActive).length;
  const activeTrips = state.trips.filter((t) => t.status !== 'CANCELLED');
  const totalSeats = activeTrips.reduce((sum, t) => {
    const vt = state.vehicleTypes.find((v) => v.id === t.vehicleTypeId);
    return sum + (vt?.passengerCapacity ?? t.totalPassengers);
  }, 0);
  const occupiedSeats = activeTrips.reduce((sum, t) => sum + t.totalPassengers, 0);
  const avgOccupancyPercent = totalSeats > 0 ? Math.round((occupiedSeats / totalSeats) * 100) : 0;

  return {
    approvedCompanies,
    activeHubs,
    activeZones: state.zones.filter((z) => z.isActive).length,
    totalSharedTrips: activeTrips.length,
    avgOccupancyPercent,
    zones: state.zones,
  };
}

export function getAdminOverview() {
  const state = readState();
  const activeTrips = state.trips.filter(
    (t) => !['PROPOSED', 'CANCELLED', 'COMPLETED'].includes(t.status),
  );
  const pendingProposals = state.trips.filter((t) => t.status === 'PROPOSED');
  const inTransitTrips = state.trips.filter((t) =>
    ['IN_PROGRESS', 'RETURN_JOURNEY', 'DRIVER_ASSIGNED'].includes(t.status),
  );
  const dispatchedTrips = state.trips.filter((t) =>
    ['DRIVER_ASSIGNED', 'IN_PROGRESS', 'RETURN_JOURNEY', 'COMPLETED'].includes(t.status),
  );
  const poolingImpact = calculatePoolingImpact(dispatchedTrips);

  const occupancyTrips = state.trips.filter((t) => t.status !== 'CANCELLED');
  const totalCap = occupancyTrips.reduce((s, t) => {
    const veh = state.vehicles.find((v) => v.id === t.vehicleId);
    const vt = state.vehicleTypes.find((x) => x.id === t.vehicleTypeId);
    return s + (veh?.passengerCapacity ?? vt?.passengerCapacity ?? t.totalPassengers);
  }, 0);
  const totalPax = occupancyTrips.reduce((s, t) => s + t.totalPassengers, 0);
  const avgOccupancyPercent = totalCap > 0 ? Number(((totalPax / totalCap) * 100).toFixed(1)) : 0;

  const billedPaise = state.invoices
    .filter((i) => i.status !== 'VOID')
    .reduce((s, i) => s + i.totalPaise, 0);

  const savingsByCompany = state.companies.map((company) => {
    const companyAllocs = state.allocations.filter(
      (a) => a.companyId === company.id && a.confirmStatus !== 'REJECTED',
    );
    const summaries = companyAllocs
      .map((allocation) => {
        const trip = state.trips.find((t) => t.id === allocation.tripId);
        if (!trip || trip.status === 'CANCELLED') return null;
        return computeSavingsForAllocation({
          allocation,
          trip,
          baselines: state.baselineCosts,
        });
      })
      .filter((x): x is SavingsSummary => x !== null);

    return {
      companyId: company.id,
      companyName: company.tradeName,
      ...aggregateSavings(summaries),
    };
  });

  return {
    kpis: {
      activeSharedRoutes: activeTrips.length,
      pendingProposals: pendingProposals.length,
      tripsInTransit: inTransitTrips.length,
      avgOccupancyPercent,
      monthlyBilledPaise: billedPaise,
      pendingCompanies: state.companies.filter((c) => c.status === 'PENDING').length,
      ...poolingImpact,
    },
    savingsByCompany,
    state,
  };
}

export function getCompanyOverview(companyId: string) {
  const state = readState();
  const company = state.companies.find((c) => c.id === companyId);
  if (!company) throw new Error('Company not found');

  const hubs = state.hubs.filter((h) => h.companyId === companyId);
  const demands = state.demands.filter((d) => d.companyId === companyId);
  const ownAllocations = state.allocations.filter(
    (a) => a.companyId === companyId && a.confirmStatus !== 'REJECTED',
  );
  const ownInvoices = state.invoices.filter((i) => i.companyId === companyId);
  const ownPayments = state.payments.filter((p) => p.companyId === companyId);
  const ownBaselines = state.baselineCosts.filter((b) => b.companyId === companyId);
  const ownPassengers = state.passengers.filter((p) => p.companyId === companyId);

  const sharedTrips = ownAllocations
    .map((alloc) => {
      const trip = state.trips.find((t) => t.id === alloc.tripId);
      if (!trip || trip.status === 'CANCELLED') return null;
      const zone = state.zones.find((z) => z.id === trip.zoneId);
      const vehicle = state.vehicles.find((v) => v.id === trip.vehicleId);
      const vt = state.vehicleTypes.find((x) => x.id === trip.vehicleTypeId);
      const savings = computeSavingsForAllocation({
        allocation: alloc,
        trip,
        baselines: ownBaselines,
      });

      const ownStops = trip.pickupSequence
        .filter((s) => s.companyId === companyId)
        .map((s) => ({
          order: s.order,
          hubName: s.hubName,
          scheduledTimeUtc: s.scheduledTimeUtc,
          passengers: s.passengers,
        }));

      const riders = ownPassengers
        .filter((p) => p.allocationId === alloc.id)
        .map((p) => ({
          ...p,
          firstName: isPassengerMaskedByRetention(p.createdAt) ? 'Masked' : p.firstName,
          maskedPhone: isPassengerMaskedByRetention(p.createdAt) ? '******' : p.maskedPhone,
        }));

      return {
        tripId: trip.id,
        tripCode: trip.tripCode,
        shiftDate: trip.shiftDate,
        status: trip.status,
        zoneName: zone?.name ?? 'Bengaluru Zone',
        vehicleReg: vehicle?.regNumber ?? null,
        vehicleCapacity:
          vehicle?.passengerCapacity ?? vt?.passengerCapacity ?? trip.totalPassengers,
        totalTripPassengers: trip.totalPassengers,
        plannedDistanceKm: trip.plannedDistanceKm,
        otherSharedSeats: Math.max(0, trip.totalPassengers - alloc.allocatedPassengers),
        outboundStartUtc: trip.outboundStartUtc,
        outboundEndUtc: trip.outboundEndUtc,
        confirmationDeadlineUtc: trip.confirmationDeadlineUtc,
        ownStops,
        allocation: alloc,
        riders,
        savings,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const activeDemands = demands.filter((d) => !['CANCELLED', 'EXPIRED'].includes(d.status));
  const savingsAgg = aggregateSavings(sharedTrips.map((t) => t.savings));
  const companyImpactByTrip = new Map<
    string,
    Pick<Trip, 'totalPassengers' | 'totalTwoWheelers' | 'plannedDistanceKm'>
  >();
  for (const sharedTrip of sharedTrips) {
    if (
      sharedTrip.allocation.confirmStatus !== 'CONFIRMED' ||
      !['DRIVER_ASSIGNED', 'IN_PROGRESS', 'RETURN_JOURNEY', 'COMPLETED'].includes(sharedTrip.status)
    ) {
      continue;
    }
    const impact = companyImpactByTrip.get(sharedTrip.tripId) ?? {
      totalPassengers: 0,
      totalTwoWheelers: 0,
      plannedDistanceKm: sharedTrip.plannedDistanceKm,
    };
    impact.totalPassengers += sharedTrip.allocation.allocatedPassengers;
    impact.totalTwoWheelers += sharedTrip.allocation.allocatedTwoWheelers;
    companyImpactByTrip.set(sharedTrip.tripId, impact);
  }
  const poolingImpact = calculatePoolingImpact(Array.from(companyImpactByTrip.values()));

  return {
    company,
    kpis: {
      registeredHubs: hubs.length,
      activeDemands: activeDemands.length,
      matchedDemands: activeDemands.filter((d) =>
        ['MATCHED', 'PROPOSED', 'CONFIRMED'].includes(d.status),
      ).length,
      pendingDemands: activeDemands.filter((d) => ['PENDING', 'UNDER_REVIEW'].includes(d.status))
        .length,
      sharedTripsCount: sharedTrips.filter((t) => t.status !== 'PROPOSED').length,
      totalRidersMoved: sharedTrips
        .filter((t) => t.allocation.confirmStatus === 'CONFIRMED')
        .reduce((s, t) => s + t.allocation.allocatedPassengers, 0),
      totalSavingsPaise: savingsAgg.savingsPaise,
      totalSavingsPercent: savingsAgg.savingsPercent,
      savingsLabel: savingsAgg.label,
      ...poolingImpact,
    },
    hubs,
    zones: state.zones.filter((z) => z.isActive),
    demands,
    sharedTrips,
    invoices: ownInvoices,
    payments: ownPayments,
    baselines: ownBaselines,
  };
}

export function getDriverOverview(driverId: string) {
  const state = readState();
  const driver = state.drivers.find((d) => d.id === driverId);
  if (!driver) throw new Error('Driver not found');

  const assignedVehicle = state.vehicles.find((v) => v.id === driver.assignedVehicleId) ?? null;

  // Driver sees ONLY trips assigned to them, without commercial pricing or post-completion PII
  const assignedTrips = state.trips
    .filter((t) => t.driverId === driverId && t.status !== 'CANCELLED')
    .map((trip) => {
      const zone = state.zones.find((z) => z.id === trip.zoneId);
      const vehicle = state.vehicles.find((v) => v.id === trip.vehicleId);
      const vehicleType = state.vehicleTypes.find((v) => v.id === trip.vehicleTypeId);
      const inTripWindow = trip.status !== 'COMPLETED';
      const manifest = inTripWindow
        ? state.passengers
            .filter((p) => p.tripId === trip.id)
            .map((p) => {
              const masked = isPassengerMaskedByRetention(p.createdAt);
              return {
                id: p.id,
                riderCode: p.riderCode,
                firstName: masked ? 'Masked' : p.firstName,
                maskedPhone: masked ? '******' : p.maskedPhone,
                boardingPin: p.boardingPin,
                boardedAt: p.boardedAt,
              };
            })
        : [];
      const events = state.tripEvents.filter((e) => e.tripId === trip.id);
      return {
        id: trip.id,
        tripCode: trip.tripCode,
        shiftDate: trip.shiftDate,
        status: trip.status,
        totalPassengers: trip.totalPassengers,
        totalTwoWheelers: trip.totalTwoWheelers,
        plannedDistanceKm: trip.plannedDistanceKm,
        returnPooled: trip.returnPooled,
        outboundStartUtc: trip.outboundStartUtc,
        outboundEndUtc: trip.outboundEndUtc,
        pickupSequence: trip.pickupSequence.map((s) => ({
          order: s.order,
          hubName: s.hubName,
          companyName: s.companyName,
          passengers: s.passengers,
          scheduledTimeUtc: s.scheduledTimeUtc,
          lat: s.lat,
          lng: s.lng,
        })),
        zoneId: trip.zoneId,
        zoneCode: zone?.code ?? 'BLR',
        zoneName: zone?.name ?? 'Bengaluru Zone',
        zoneLat: zone?.centroidLat ?? null,
        zoneLng: zone?.centroidLng ?? null,
        zoneRadiusKm: zone?.radiusKm ?? 1.5,
        vehicleCapacity:
          vehicle?.passengerCapacity ?? vehicleType?.passengerCapacity ?? trip.totalPassengers,
        twoWheelerCapacity:
          vehicle?.twoWheelerCapacity ?? vehicleType?.twoWheelerCapacity ?? trip.totalTwoWheelers,
        manifest,
        events,
      };
    });

  return {
    driver,
    assignedVehicle,
    activeTrips: assignedTrips.filter((t) => t.status !== 'COMPLETED'),
    completedTrips: assignedTrips.filter((t) => t.status === 'COMPLETED'),
  };
}

export function getPartnerOverview(userId: string) {
  const state = readState();
  const account = DEMO_ACCOUNTS.find((a) => a.userId === userId);
  if (!account || !account.companyId) throw new Error('Delivery partner not found');

  const company = state.companies.find((c) => c.id === account.companyId);
  if (!company || company.status !== 'APPROVED') {
    return {
      partner: account,
      companyName: company?.tradeName ?? account.companyName ?? 'RoutePool Partner',
      activeRide: null,
      rideHistory: [],
    };
  }

  const myRecords = state.passengers.filter(
    (p) =>
      p.companyId === account.companyId &&
      (p.userId === userId || (account.riderCode && p.riderCode === account.riderCode)),
  );

  const rides = myRecords
    .map((pax) => {
      const trip = state.trips.find((t) => t.id === pax.tripId);
      if (!trip || trip.status === 'CANCELLED') return null;
      const zone = state.zones.find((z) => z.id === trip.zoneId);
      const vehicle = state.vehicles.find((v) => v.id === trip.vehicleId);
      const driver = state.drivers.find((d) => d.id === trip.driverId);
      const myStop = trip.pickupSequence.find((s) => s.companyId === account.companyId);
      if (!myStop) return null;

      return {
        tripId: trip.id,
        tripCode: trip.tripCode,
        shiftDate: trip.shiftDate,
        status: trip.status,
        zoneName: zone?.name ?? 'Bengaluru Zone',
        vehicleReg: vehicle?.regNumber ?? 'Pending Vehicle',
        driverName: driver?.fullName ?? 'Pending Driver',
        boardingPassCode: `RP-${pax.riderCode}-BLR`,
        boardingPin: pax.boardingPin,
        boardedAt: pax.boardedAt,
        pickupHubName: myStop.hubName,
        pickupLat: myStop.lat,
        pickupLng: myStop.lng,
        pickupTimeUtc: myStop.scheduledTimeUtc,
        plannedDistanceKm: trip.plannedDistanceKm,
        zoneId: trip.zoneId,
        zoneCode: zone?.code ?? 'BLR',
        dropLat: zone?.centroidLat ?? null,
        dropLng: zone?.centroidLng ?? null,
        zoneRadiusKm: zone?.radiusKm ?? 1.5,
        dropTimeUtc: trip.outboundEndUtc,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return {
    partner: account,
    companyName: company.tradeName,
    activeRide: rides.find((r) => r.status !== 'COMPLETED') ?? null,
    rideHistory: rides.filter((r) => r.status === 'COMPLETED'),
  };
}

// ---------------------------------------------------------------------------
// Mutations (Every business rule & audit/outbox event)
// ---------------------------------------------------------------------------

export function registerPendingCompany(input: {
  legalName: string;
  tradeName: string;
  gstin?: string;
  contactEmail: string;
  contactPhone: string;
}): Company {
  return mutateState((state) => {
    const dup = state.companies.find(
      (c) =>
        c.contactEmail.toLowerCase() === input.contactEmail.toLowerCase() ||
        c.legalName.toLowerCase() === input.legalName.toLowerCase(),
    );
    if (dup) {
      throw new Error('A company with this legal name or contact email is already registered');
    }

    const code = `comp-${crypto.randomUUID().slice(0, 6)}`;
    const company: Company = {
      id: `comp-${crypto.randomUUID().slice(0, 8)}`,
      code,
      legalName: input.legalName,
      tradeName: input.tradeName,
      gstin: input.gstin || null,
      contactEmail: input.contactEmail,
      contactPhone: input.contactPhone,
      billingModel: 'PER_PASSENGER',
      status: 'PENDING',
      statusReason: 'Self-registered via public portal',
      createdAt: new Date().toISOString(),
    };
    state.companies.push(company);
    addAudit(state, {
      companyId: company.id,
      actorUsername: 'public',
      action: 'COMPANY_REGISTERED',
      entityType: 'Company',
      entityId: company.id,
    });
    addOutbox(state, {
      eventType: 'RP-01.company.registered',
      companyId: company.id,
      aggregateId: company.id,
      payload: { tradeName: company.tradeName, contactEmail: company.contactEmail },
    });
    return company;
  });
}

export function setCompanyStatus(input: {
  companyId: string;
  status: CompanyStatus;
  reason: string;
  actorUsername: string;
}): Company {
  return mutateState((state) => {
    const company = state.companies.find((c) => c.id === input.companyId);
    if (!company) throw new Error('Company not found');
    const nowIso = new Date().toISOString();
    company.status = input.status;
    company.statusReason = input.reason;

    if (input.status === 'SUSPENDED' || input.status === 'REJECTED') {
      // Cancel in-flight pending/proposed demands and trigger revalidation on pending trips
      for (const demand of state.demands) {
        if (
          demand.companyId === company.id &&
          ['PENDING', 'UNDER_REVIEW', 'MATCHED', 'PROPOSED'].includes(demand.status)
        ) {
          demand.status = 'CANCELLED';
          demand.updatedAt = nowIso;
        }
      }
      for (const alloc of state.allocations) {
        if (alloc.companyId === company.id && alloc.confirmStatus !== 'REJECTED') {
          const trip = state.trips.find((t) => t.id === alloc.tripId);
          if (trip && ['PROPOSED', 'AWAITING_COMPANY_CONFIRMATION'].includes(trip.status)) {
            alloc.confirmStatus = 'REJECTED';
            alloc.rejectionReason = `Company ${input.status}: ${input.reason}`;
            revalidateTripAfterAllocationChange(state, trip, input.actorUsername, nowIso);
          }
        }
      }
    }

    addAudit(state, {
      companyId: company.id,
      actorUsername: input.actorUsername,
      action: `COMPANY_${input.status}`,
      entityType: 'Company',
      entityId: company.id,
      reason: input.reason,
    });
    addOutbox(state, {
      eventType: `RP-01.company.${input.status.toLowerCase()}`,
      companyId: company.id,
      aggregateId: company.id,
      payload: { status: input.status, reason: input.reason },
    });
    return company;
  });
}

export function createDeliveryZone(input: {
  code: string;
  name: string;
  centroidLat: number;
  centroidLng: number;
  radiusKm: number;
  adjacentZoneCodes: string[];
  actorUsername: string;
}): DeliveryZone {
  if (!isValidCoordinate(input.centroidLat, input.centroidLng)) {
    throw new Error('Invalid zone centroid coordinates');
  }
  return mutateState((state) => {
    if (state.zones.some((z) => z.code === input.code)) {
      throw new Error(`Zone code ${input.code} already exists`);
    }
    const zone: DeliveryZone = {
      id: `zone-${crypto.randomUUID().slice(0, 8)}`,
      code: input.code,
      name: input.name,
      city: 'Bengaluru',
      centroidLat: input.centroidLat,
      centroidLng: input.centroidLng,
      radiusKm: input.radiusKm,
      adjacentZoneCodes: input.adjacentZoneCodes,
      standardDwellMins: 10,
      isActive: true,
    };
    state.zones.push(zone);
    addAudit(state, {
      companyId: null,
      actorUsername: input.actorUsername,
      action: 'ZONE_CREATED',
      entityType: 'DeliveryZone',
      entityId: zone.id,
    });
    return zone;
  });
}

export function createCompanyHub(input: {
  companyId: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  supervisorName?: string;
  supervisorPhone?: string;
  actorUsername: string;
}): Hub {
  if (!isValidCoordinate(input.lat, input.lng)) {
    throw new Error('Invalid hub coordinates');
  }
  return mutateState((state) => {
    ensureApprovedCompany(state, input.companyId);
    const hub: Hub = {
      id: `hub-${crypto.randomUUID().slice(0, 8)}`,
      companyId: input.companyId,
      name: input.name,
      address: input.address,
      lat: input.lat,
      lng: input.lng,
      supervisorName: input.supervisorName || null,
      supervisorPhone: input.supervisorPhone || null,
      isActive: true,
    };
    state.hubs.push(hub);
    addAudit(state, {
      companyId: input.companyId,
      actorUsername: input.actorUsername,
      action: 'HUB_CREATED',
      entityType: 'Hub',
      entityId: hub.id,
    });
    return hub;
  });
}

export function createCompanyDemand(input: {
  companyId: string;
  hubId: string;
  zoneId: string;
  shiftDate: string;
  passengerCount: number;
  twoWheelerCount: number;
  earliestPickupUtc: string;
  preferredPickupUtc: string;
  latestPickupUtc: string;
  returnEarliestUtc?: string | null;
  returnLatestUtc?: string | null;
  notes?: string | null;
  actorUsername: string;
}): DeliveryDemand {
  if (
    !Number.isInteger(input.passengerCount) ||
    input.passengerCount <= 0 ||
    input.passengerCount > 50
  ) {
    throw new Error('Passenger count must be between 1 and 50');
  }
  if (
    !Number.isInteger(input.twoWheelerCount) ||
    input.twoWheelerCount < 0 ||
    input.twoWheelerCount > 20
  ) {
    throw new Error('Two-wheeler count must be between 0 and 20');
  }
  if (!isValidYmdDate(input.shiftDate) || isPastDateIst(input.shiftDate)) {
    throw new Error('Shift date must be a valid today/future IST date');
  }
  const eMs = new Date(input.earliestPickupUtc).getTime();
  const pMs = new Date(input.preferredPickupUtc).getTime();
  const lMs = new Date(input.latestPickupUtc).getTime();
  if (Number.isNaN(eMs) || Number.isNaN(pMs) || Number.isNaN(lMs) || !(eMs <= pMs && pMs <= lMs)) {
    throw new Error('Pickup times must satisfy earliest <= preferred <= latest');
  }
  if (
    (input.returnEarliestUtc && !input.returnLatestUtc) ||
    (!input.returnEarliestUtc && input.returnLatestUtc)
  ) {
    throw new Error('Both return earliest and return latest times must be provided together');
  }
  if (input.returnEarliestUtc && input.returnLatestUtc) {
    const rE = new Date(input.returnEarliestUtc).getTime();
    const rL = new Date(input.returnLatestUtc).getTime();
    if (Number.isNaN(rE) || Number.isNaN(rL) || rE > rL) {
      throw new Error('Return earliest time cannot be after return latest time');
    }
  }

  return mutateState((state) => {
    ensureApprovedCompany(state, input.companyId);
    const hub = state.hubs.find(
      (h) => h.id === input.hubId && h.companyId === input.companyId && h.isActive,
    );
    if (!hub) throw new Error('Active hub not found for your company');
    const zone = state.zones.find((z) => z.id === input.zoneId && z.isActive);
    if (!zone) throw new Error('Selected delivery zone is not active');

    const afterCutoff = isDemandAfterCutoff(input.shiftDate, state.settings.cutoffIstHhmm);
    const nowIso = new Date().toISOString();
    const demand: DeliveryDemand = {
      id: `dem-${crypto.randomUUID().slice(0, 8)}`,
      companyId: input.companyId,
      hubId: input.hubId,
      zoneId: input.zoneId,
      shiftDate: input.shiftDate,
      passengerCount: input.passengerCount,
      twoWheelerCount: input.twoWheelerCount,
      earliestPickupUtc: input.earliestPickupUtc,
      preferredPickupUtc: input.preferredPickupUtc,
      latestPickupUtc: input.latestPickupUtc,
      returnEarliestUtc: input.returnEarliestUtc ?? null,
      returnLatestUtc: input.returnLatestUtc ?? null,
      afterCutoff,
      status: afterCutoff ? 'UNDER_REVIEW' : 'PENDING',
      notes: input.notes ?? null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    state.demands.unshift(demand);
    addAudit(state, {
      companyId: input.companyId,
      actorUsername: input.actorUsername,
      action: 'DEMAND_CREATED',
      entityType: 'DeliveryDemand',
      entityId: demand.id,
      reason: afterCutoff ? 'Submitted after cutoff -> UNDER_REVIEW' : null,
    });
    addOutbox(state, {
      eventType: 'RP-02.demand.submitted',
      companyId: input.companyId,
      aggregateId: demand.id,
      payload: { shiftDate: demand.shiftDate, passengerCount: demand.passengerCount, afterCutoff },
    });
    return demand;
  });
}

export function updateOrCancelCompanyDemand(input: {
  companyId: string;
  demandId: string;
  action: 'EDIT' | 'CANCEL';
  passengerCount?: number;
  notes?: string;
  actorUsername: string;
}): DeliveryDemand {
  return mutateState((state) => {
    ensureApprovedCompany(state, input.companyId);
    const demand = state.demands.find(
      (d) => d.id === input.demandId && d.companyId === input.companyId,
    );
    if (!demand) throw new Error('Demand not found for this company');

    if (demand.status !== 'PENDING' && demand.status !== 'UNDER_REVIEW') {
      throw new Error(
        `Cannot ${input.action.toLowerCase()} demand once status is ${demand.status}`,
      );
    }

    if (input.action === 'EDIT') {
      if (input.passengerCount !== undefined) {
        if (
          !Number.isInteger(input.passengerCount) ||
          input.passengerCount <= 0 ||
          input.passengerCount > 50
        ) {
          throw new Error('Passenger count must be between 1 and 50');
        }
        demand.passengerCount = input.passengerCount;
      }
      if (input.notes !== undefined) demand.notes = input.notes;
      demand.updatedAt = new Date().toISOString();
      addAudit(state, {
        companyId: input.companyId,
        actorUsername: input.actorUsername,
        action: 'DEMAND_UPDATED',
        entityType: 'DeliveryDemand',
        entityId: demand.id,
      });
      return demand;
    }

    demand.status = 'CANCELLED';
    demand.updatedAt = new Date().toISOString();
    addAudit(state, {
      companyId: input.companyId,
      actorUsername: input.actorUsername,
      action: 'DEMAND_CANCELLED',
      entityType: 'DeliveryDemand',
      entityId: demand.id,
    });
    return demand;
  });
}

export function executeMatchingEngine(
  actorUsername: string,
  settingsOverride?: Partial<MatchingSettings>,
) {
  return mutateState((state) => {
    if (settingsOverride) {
      state.settings = { ...state.settings, ...settingsOverride };
    }
    const result = runRuleBasedMatching({
      demands: state.demands,
      companies: state.companies,
      hubs: state.hubs,
      zones: state.zones,
      vehicleTypes: state.vehicleTypes,
      baselines: state.baselineCosts,
      existingTrips: state.trips,
      existingAllocations: state.allocations,
      settings: state.settings,
    });

    for (const trip of result.createdTrips) {
      state.trips.unshift(trip);
      state.tripEvents.unshift({
        id: `evt-${crypto.randomUUID().slice(0, 8)}`,
        tripId: trip.id,
        actorUsername,
        fromStatus: null,
        toStatus: 'PROPOSED',
        note: `Matcher created proposal ${trip.tripCode} for ${trip.totalPassengers} riders`,
        occurredAt: new Date().toISOString(),
      });
    }
    for (const alloc of result.createdAllocations) {
      state.allocations.push(alloc);
    }
    for (const dId of result.matchedDemandIds) {
      const demand = state.demands.find((d) => d.id === dId);
      if (demand) {
        demand.status = 'MATCHED';
        demand.updatedAt = new Date().toISOString();
      }
    }

    addAudit(state, {
      companyId: null,
      actorUsername,
      action: 'MATCHING_RUN',
      entityType: 'Trip',
      entityId: result.createdTrips[0]?.id ?? 'none',
      reason: `Created ${result.createdTrips.length} proposals`,
    });
    if (result.createdTrips.length > 0) {
      addOutbox(state, {
        eventType: 'RP-03.matching.completed',
        companyId: null,
        aggregateId: result.createdTrips[0].id,
        payload: { proposalsCreated: result.createdTrips.length },
      });
    }
    return result;
  });
}

export function decideProposal(input: {
  tripId: string;
  decision: 'APPROVE' | 'REJECT' | 'CANCEL';
  actorUsername: string;
}): Trip {
  return mutateState((state) => {
    const trip = state.trips.find((t) => t.id === input.tripId);
    if (!trip) throw new Error('Trip not found');

    const activeAllocs = state.allocations.filter(
      (a) => a.tripId === trip.id && a.confirmStatus !== 'REJECTED',
    );
    const nowIso = new Date().toISOString();

    if (input.decision === 'APPROVE') {
      assertLegalTransition(trip, 'AWAITING_COMPANY_CONFIRMATION', state.allocations);
      assertTripCompaniesApproved(state, trip.id);
      const prev = trip.status;
      trip.status = 'AWAITING_COMPANY_CONFIRMATION';
      trip.adminApproved = true;
      trip.confirmationDeadlineUtc = new Date(
        Date.now() + state.settings.confirmationWindowMins * 60_000,
      ).toISOString();
      trip.updatedAt = nowIso;

      for (const alloc of activeAllocs) {
        const demand = state.demands.find((d) => d.id === alloc.demandId);
        if (demand && demand.status !== 'CANCELLED') demand.status = 'PROPOSED';
        addOutbox(state, {
          eventType: 'RP-04.trip.confirmation_requested',
          companyId: alloc.companyId,
          aggregateId: trip.id,
          payload: { tripCode: trip.tripCode, allocatedCostPaise: alloc.allocatedCostPaise },
        });
      }

      state.tripEvents.unshift({
        id: `evt-${crypto.randomUUID().slice(0, 8)}`,
        tripId: trip.id,
        actorUsername: input.actorUsername,
        fromStatus: prev,
        toStatus: trip.status,
        note: 'Proposal approved by Admin and released to companies',
        occurredAt: nowIso,
      });
      addAudit(state, {
        companyId: null,
        actorUsername: input.actorUsername,
        action: 'PROPOSAL_APPROVED',
        entityType: 'Trip',
        entityId: trip.id,
      });
      return trip;
    }

    assertLegalTransition(trip, 'CANCELLED', state.allocations);
    const prev = trip.status;
    trip.status = 'CANCELLED';
    trip.updatedAt = nowIso;
    for (const alloc of activeAllocs) {
      alloc.confirmStatus = 'REJECTED';
      alloc.rejectionReason = `Trip ${input.decision.toLowerCase()}ed by Admin`;
      const demand = state.demands.find((d) => d.id === alloc.demandId);
      if (demand && demand.status !== 'CANCELLED') demand.status = 'PENDING';
    }
    state.tripEvents.unshift({
      id: `evt-${crypto.randomUUID().slice(0, 8)}`,
      tripId: trip.id,
      actorUsername: input.actorUsername,
      fromStatus: prev,
      toStatus: 'CANCELLED',
      note: `Trip ${input.decision.toLowerCase()}ed by Admin; demands returned to PENDING`,
      occurredAt: nowIso,
    });
    addAudit(state, {
      companyId: null,
      actorUsername: input.actorUsername,
      action: `TRIP_${input.decision}`,
      entityType: 'Trip',
      entityId: trip.id,
    });
    return trip;
  });
}

export function assignFleetToTrip(input: {
  tripId: string;
  vehicleId: string;
  driverId: string;
  actorUsername: string;
}): Trip {
  return mutateState((state) => {
    const trip = state.trips.find((t) => t.id === input.tripId);
    if (!trip) throw new Error('Trip not found');
    const vehicle = state.vehicles.find((v) => v.id === input.vehicleId);
    if (!vehicle) throw new Error('Vehicle not found');
    const driver = state.drivers.find((d) => d.id === input.driverId);
    if (!driver) throw new Error('Driver not found');

    assertTripCompaniesApproved(state, trip.id);
    assertLegalTransition(trip, 'VEHICLE_ASSIGNED', state.allocations);
    assertVehicleAssignable({ vehicle, trip, allTrips: state.trips });
    assertDriverAssignable({ driver, trip, allTrips: state.trips });

    const prev = trip.status;
    trip.vehicleId = vehicle.id;
    trip.driverId = driver.id;
    trip.status = 'DRIVER_ASSIGNED';
    trip.updatedAt = new Date().toISOString();

    state.tripEvents.unshift({
      id: `evt-${crypto.randomUUID().slice(0, 8)}`,
      tripId: trip.id,
      actorUsername: input.actorUsername,
      fromStatus: prev,
      toStatus: 'DRIVER_ASSIGNED',
      note: `Assigned ${vehicle.regNumber} and driver ${driver.fullName}`,
      occurredAt: new Date().toISOString(),
    });
    addAudit(state, {
      companyId: null,
      actorUsername: input.actorUsername,
      action: 'FLEET_ASSIGNED',
      entityType: 'Trip',
      entityId: trip.id,
    });
    return trip;
  });
}

export function respondToAllocation(input: {
  companyId: string;
  allocationId: string;
  action: 'CONFIRM' | 'REJECT' | 'REDUCE';
  newPassengerCount?: number;
  reason?: string;
  actorUsername: string;
}) {
  return mutateState((state) => {
    ensureApprovedCompany(state, input.companyId);
    const alloc = state.allocations.find(
      (a) => a.id === input.allocationId && a.companyId === input.companyId,
    );
    if (!alloc) throw new Error('Allocation not found for this company');
    if (alloc.confirmStatus !== 'PENDING' && alloc.confirmStatus !== 'CHANGE_REQUESTED') {
      throw new Error(`Allocation is already ${alloc.confirmStatus} and cannot be modified`);
    }

    const trip = state.trips.find((t) => t.id === alloc.tripId);
    if (!trip) throw new Error('Trip not found');
    if (trip.status !== 'AWAITING_COMPANY_CONFIRMATION') {
      throw new Error(`Trip is ${trip.status} and no longer awaiting company confirmation`);
    }

    if (
      trip.confirmationDeadlineUtc &&
      Date.now() > new Date(trip.confirmationDeadlineUtc).getTime()
    ) {
      alloc.confirmStatus = 'EXPIRED';
      throw new Error('Confirmation window has expired; contact RoutePool Admin');
    }

    const nowIso = new Date().toISOString();

    if (input.action === 'CONFIRM') {
      assertTripCompaniesApproved(state, trip.id);
      alloc.confirmStatus = 'CONFIRMED';
      alloc.confirmedAt = nowIso;
      const demand = state.demands.find((d) => d.id === alloc.demandId);
      if (demand) demand.status = 'CONFIRMED';

      const activeTripAllocs = state.allocations.filter(
        (a) => a.tripId === trip.id && a.confirmStatus !== 'REJECTED',
      );
      if (
        activeTripAllocs.length > 0 &&
        activeTripAllocs.every((a) => a.confirmStatus === 'CONFIRMED')
      ) {
        assertLegalTransition(trip, 'CONFIRMED', state.allocations);
        trip.status = 'CONFIRMED';
        trip.updatedAt = nowIso;
        state.tripEvents.unshift({
          id: `evt-${crypto.randomUUID().slice(0, 8)}`,
          tripId: trip.id,
          actorUsername: input.actorUsername,
          fromStatus: 'AWAITING_COMPANY_CONFIRMATION',
          toStatus: 'CONFIRMED',
          note: 'All participating companies confirmed allocations',
          occurredAt: nowIso,
        });
      }
      addAudit(state, {
        companyId: input.companyId,
        actorUsername: input.actorUsername,
        action: 'ALLOCATION_CONFIRMED',
        entityType: 'TripAllocation',
        entityId: alloc.id,
      });
    } else if (input.action === 'REJECT') {
      alloc.confirmStatus = 'REJECTED';
      alloc.rejectionReason = input.reason ?? 'Rejected by company';
      const demand = state.demands.find((d) => d.id === alloc.demandId);
      if (demand) demand.status = 'PENDING';
      revalidateTripAfterAllocationChange(state, trip, input.actorUsername, nowIso);
      addAudit(state, {
        companyId: input.companyId,
        actorUsername: input.actorUsername,
        action: 'ALLOCATION_REJECT',
        entityType: 'TripAllocation',
        entityId: alloc.id,
        reason: alloc.rejectionReason,
      });
    } else {
      const reduced = input.newPassengerCount ?? 0;
      if (!Number.isInteger(reduced) || reduced <= 0 || reduced >= alloc.allocatedPassengers) {
        throw new Error('Reduced passenger count must be > 0 and less than current allocation');
      }
      alloc.allocatedPassengers = reduced;
      alloc.confirmStatus = 'CONFIRMED';
      alloc.confirmedAt = nowIso;
      alloc.rejectionReason = input.reason ?? `Reduced to ${reduced} passengers`;
      revalidateTripAfterAllocationChange(state, trip, input.actorUsername, nowIso);
      addAudit(state, {
        companyId: input.companyId,
        actorUsername: input.actorUsername,
        action: 'ALLOCATION_REDUCE',
        entityType: 'TripAllocation',
        entityId: alloc.id,
        reason: alloc.rejectionReason,
      });
    }

    // Return anonymized summary so rival company pickupSequence stops are never leaked
    return {
      tripSummary: {
        id: trip.id,
        tripCode: trip.tripCode,
        status: trip.status,
        totalPassengers: trip.totalPassengers,
        ownStops: trip.pickupSequence
          .filter((s) => s.companyId === input.companyId)
          .map((s) => ({
            order: s.order,
            hubName: s.hubName,
            scheduledTimeUtc: s.scheduledTimeUtc,
            passengers: s.passengers,
          })),
      },
      allocation: alloc,
    };
  });
}

export function addPassengerToAllocation(input: {
  companyId: string;
  allocationId: string;
  riderCode: string;
  firstName: string;
  phone: string;
  actorUsername: string;
}): TripPassenger {
  return mutateState((state) => {
    ensureApprovedCompany(state, input.companyId);
    const alloc = state.allocations.find(
      (a) => a.id === input.allocationId && a.companyId === input.companyId,
    );
    if (!alloc) throw new Error('Allocation not found for this company');
    if (alloc.confirmStatus !== 'CONFIRMED') {
      throw new Error('Passenger details can only be added after allocation confirmation');
    }

    const trip = state.trips.find((t) => t.id === alloc.tripId);
    if (!trip || trip.status === 'COMPLETED' || trip.status === 'CANCELLED') {
      throw new Error('Cannot add passengers to a completed or cancelled trip');
    }

    const existing = state.passengers.filter((p) => p.allocationId === alloc.id);
    if (existing.length >= alloc.allocatedPassengers) {
      throw new Error(`Allocation seat limit (${alloc.allocatedPassengers}) reached`);
    }
    if (existing.some((p) => p.riderCode.toLowerCase() === input.riderCode.toLowerCase())) {
      throw new Error(`Rider code ${input.riderCode} is already on this trip`);
    }

    const pax: TripPassenger = {
      id: `pax-${crypto.randomUUID().slice(0, 8)}`,
      allocationId: alloc.id,
      tripId: alloc.tripId,
      companyId: input.companyId,
      userId: null,
      riderCode: input.riderCode,
      firstName: input.firstName,
      maskedPhone: maskPhoneNumber(input.phone),
      boardingPin: String(crypto.randomInt(1000, 10000)),
      boardedAt: null,
      createdAt: new Date().toISOString(),
    };
    state.passengers.push(pax);
    if (
      !state.deliveryPartners.some(
        (dp) => dp.riderCode.toLowerCase() === input.riderCode.toLowerCase(),
      )
    ) {
      const demand = state.demands.find((d) => d.id === alloc.demandId);
      const trip = state.trips.find((t) => t.id === alloc.tripId);
      state.deliveryPartners.push({
        id: `delp-${crypto.randomUUID().slice(0, 8)}`,
        userId: `usr-${crypto.randomUUID().slice(0, 8)}`,
        companyId: input.companyId,
        hubId: demand?.hubId ?? null,
        preferredZoneId: trip?.zoneId ?? null,
        username: `delp_${input.riderCode.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
        riderCode: input.riderCode,
        fullName: input.firstName,
        phone: maskPhoneNumber(input.phone),
        twoWheelerReg: null,
        isActive: true,
      });
    }
    addAudit(state, {
      companyId: input.companyId,
      actorUsername: input.actorUsername,
      action: 'PASSENGER_ADDED',
      entityType: 'TripPassenger',
      entityId: pax.id,
    });
    return pax;
  });
}

export function updateDriverTripProgress(input: {
  driverId: string;
  tripId: string;
  action: 'START_TRIP' | 'RETURN_JOURNEY' | 'COMPLETE_TRIP' | 'BOARD_PASSENGER' | 'REPORT_DELAY';
  passengerId?: string;
  note?: string;
  actorUsername: string;
}): Trip {
  return mutateState((state) => {
    const trip = state.trips.find((t) => t.id === input.tripId);
    if (!trip) throw new Error('Trip not found');
    if (trip.driverId !== input.driverId) {
      throw new Error('Forbidden: You are not assigned to this trip');
    }
    if (trip.status === 'COMPLETED' || trip.status === 'CANCELLED') {
      throw new Error(`Trip is already ${trip.status}`);
    }
    const nowIso = new Date().toISOString();

    if (input.action === 'BOARD_PASSENGER') {
      if (!['DRIVER_ASSIGNED', 'IN_PROGRESS', 'RETURN_JOURNEY'].includes(trip.status)) {
        throw new Error(`Cannot board passengers while trip is ${trip.status}`);
      }
      const pax = state.passengers.find((p) => p.id === input.passengerId && p.tripId === trip.id);
      if (!pax) throw new Error('Passenger not on this trip manifest');
      pax.boardedAt = nowIso;
      addAudit(state, {
        companyId: pax.companyId,
        actorUsername: input.actorUsername,
        action: 'PASSENGER_BOARDED',
        entityType: 'TripPassenger',
        entityId: pax.id,
      });
      return trip;
    }

    if (input.action === 'REPORT_DELAY') {
      state.tripEvents.unshift({
        id: `evt-${crypto.randomUUID().slice(0, 8)}`,
        tripId: trip.id,
        actorUsername: input.actorUsername,
        fromStatus: trip.status,
        toStatus: trip.status,
        note: `DELAY / ISSUE: ${input.note || 'Traffic or breakdown reported'}`,
        occurredAt: nowIso,
      });
      addOutbox(state, {
        eventType: 'RP-05.trip.delay_reported',
        companyId: null,
        aggregateId: trip.id,
        payload: { tripCode: trip.tripCode, note: input.note ?? 'Traffic delay' },
      });
      return trip;
    }

    const targetStatusMap: Record<'START_TRIP' | 'RETURN_JOURNEY' | 'COMPLETE_TRIP', TripStatus> = {
      START_TRIP: 'IN_PROGRESS',
      RETURN_JOURNEY: 'RETURN_JOURNEY',
      COMPLETE_TRIP: 'COMPLETED',
    };
    const nextStatus = targetStatusMap[input.action];
    if (nextStatus === 'IN_PROGRESS') {
      assertTripCompaniesApproved(state, trip.id);
    }
    assertLegalTransition(trip, nextStatus, state.allocations);

    const prevStatus = trip.status;
    trip.status = nextStatus;
    trip.updatedAt = nowIso;

    const driver = state.drivers.find((d) => d.id === input.driverId);
    if (driver) {
      if (nextStatus === 'IN_PROGRESS') {
        driver.status = 'ON_TRIP';
      } else if (nextStatus === 'COMPLETED') {
        const hasOtherActive = state.trips.some(
          (other) =>
            other.id !== trip.id &&
            other.driverId === driver.id &&
            (other.status === 'IN_PROGRESS' || other.status === 'RETURN_JOURNEY'),
        );
        if (!hasOtherActive) driver.status = 'AVAILABLE';
      }
    }

    if (nextStatus === 'COMPLETED') {
      addOutbox(state, {
        eventType: 'RP-06.trip.completed',
        companyId: null,
        aggregateId: trip.id,
        payload: { tripCode: trip.tripCode },
      });
    }

    state.tripEvents.unshift({
      id: `evt-${crypto.randomUUID().slice(0, 8)}`,
      tripId: trip.id,
      actorUsername: input.actorUsername,
      fromStatus: prevStatus,
      toStatus: nextStatus,
      note: input.note || `Driver updated trip to ${nextStatus}`,
      occurredAt: nowIso,
    });
    addAudit(state, {
      companyId: null,
      actorUsername: input.actorUsername,
      action: `TRIP_${nextStatus}`,
      entityType: 'Trip',
      entityId: trip.id,
    });
    return trip;
  });
}

export function addFleetVehicle(input: {
  vehicleTypeId: string;
  regNumber: string;
  insuranceExpiresOn: string;
  permitExpiresOn: string;
  actorUsername: string;
}): Vehicle {
  if (!isValidYmdDate(input.insuranceExpiresOn) || !isValidYmdDate(input.permitExpiresOn)) {
    throw new Error('Insurance and permit expiry must be valid YYYY-MM-DD calendar dates');
  }
  return mutateState((state) => {
    const normalizedReg = input.regNumber.trim().toUpperCase();
    if (state.vehicles.some((v) => v.regNumber === normalizedReg)) {
      throw new Error(`Vehicle ${normalizedReg} is already registered`);
    }
    const vt = state.vehicleTypes.find((v) => v.id === input.vehicleTypeId);
    if (!vt) throw new Error('Vehicle type not found');
    const vehicle: Vehicle = {
      id: `veh-${crypto.randomUUID().slice(0, 8)}`,
      vehicleTypeId: vt.id,
      regNumber: normalizedReg,
      passengerCapacity: vt.passengerCapacity,
      twoWheelerCapacity: vt.twoWheelerCapacity,
      insuranceExpiresOn: input.insuranceExpiresOn,
      permitExpiresOn: input.permitExpiresOn,
      status: 'ACTIVE',
    };
    state.vehicles.push(vehicle);
    addAudit(state, {
      companyId: null,
      actorUsername: input.actorUsername,
      action: 'VEHICLE_ADDED',
      entityType: 'Vehicle',
      entityId: vehicle.id,
    });
    return vehicle;
  });
}

export function generateInvoice(input: { companyId: string; actorUsername: string }): Invoice {
  return mutateState((state) => {
    const company = state.companies.find((c) => c.id === input.companyId);
    if (!company) throw new Error('Company not found');

    const invoice = buildCompanyInvoice({
      company,
      trips: state.trips,
      allocations: state.allocations,
      existingInvoices: state.invoices,
      rateCards: state.rateCards,
      issuedAtIso: new Date().toISOString(),
    });
    state.invoices.unshift(invoice);
    addAudit(state, {
      companyId: company.id,
      actorUsername: input.actorUsername,
      action: 'INVOICE_GENERATED',
      entityType: 'Invoice',
      entityId: invoice.id,
    });
    addOutbox(state, {
      eventType: 'RP-06.invoice.issued',
      companyId: company.id,
      aggregateId: invoice.id,
      payload: { invoiceNumber: invoice.invoiceNumber, totalPaise: invoice.totalPaise },
    });
    return invoice;
  });
}

export function recordInvoicePayment(input: {
  invoiceId: string;
  amountPaise: number;
  reference: string;
  actorUsername: string;
}) {
  return mutateState((state) => {
    const invoice = state.invoices.find((i) => i.id === input.invoiceId);
    if (!invoice) throw new Error('Invoice not found');
    if (invoice.status === 'VOID' || invoice.status === 'PAID') {
      throw new Error(`Cannot record payment for ${invoice.status} invoice`);
    }
    if (input.amountPaise <= 0) throw new Error('Payment amount must be positive');

    const alreadyPaid = state.payments
      .filter((p) => p.invoiceId === invoice.id)
      .reduce((s, p) => s + p.amountPaise, 0);
    const remaining = invoice.totalPaise - alreadyPaid;
    if (input.amountPaise > remaining) {
      throw new Error(`Payment exceeds remaining invoice balance (${remaining} paise)`);
    }

    const payment = {
      id: `pay-${crypto.randomUUID().slice(0, 8)}`,
      invoiceId: invoice.id,
      companyId: invoice.companyId,
      amountPaise: input.amountPaise,
      reference: input.reference,
      paidAt: new Date().toISOString(),
      recordedByUsername: input.actorUsername,
    };
    state.payments.unshift(payment);

    if (alreadyPaid + input.amountPaise >= invoice.totalPaise) {
      invoice.status = 'PAID';
    }

    addAudit(state, {
      companyId: invoice.companyId,
      actorUsername: input.actorUsername,
      action: 'PAYMENT_RECORDED',
      entityType: 'Payment',
      entityId: payment.id,
      reason: input.reference,
    });
    return { invoice, payment };
  });
}

export function submitBaselineCost(input: {
  companyId: string;
  zoneId: string | null;
  periodLabel: string;
  costPerPassengerPaise: number | null;
  costPerTripPaise: number | null;
  source: BaselineSource;
  supportingDocRef: string | null;
  actorUsername: string;
}): BaselineCost {
  return mutateState((state) => {
    ensureApprovedCompany(state, input.companyId);
    if (input.zoneId && !state.zones.some((z) => z.id === input.zoneId && z.isActive)) {
      throw new Error('Selected zone does not exist');
    }
    if (input.costPerPassengerPaise !== null && input.costPerPassengerPaise < 100) {
      throw new Error('Baseline cost per passenger must be at least ₹1');
    }
    const record: BaselineCost = {
      id: `base-${crypto.randomUUID().slice(0, 8)}`,
      companyId: input.companyId,
      zoneId: input.zoneId,
      periodLabel: input.periodLabel,
      costPerPassengerPaise: input.costPerPassengerPaise,
      costPerTripPaise: input.costPerTripPaise,
      source: input.source,
      supportingDocRef: input.supportingDocRef,
      enteredByUsername: input.actorUsername,
      verifiedByAdmin: false,
      verifiedAt: null,
      createdAt: new Date().toISOString(),
    };
    state.baselineCosts.unshift(record);
    addAudit(state, {
      companyId: input.companyId,
      actorUsername: input.actorUsername,
      action: 'BASELINE_SUBMITTED',
      entityType: 'BaselineCost',
      entityId: record.id,
    });
    return record;
  });
}

export function verifyBaselineCost(input: {
  baselineId: string;
  verified: boolean;
  actorUsername: string;
}): BaselineCost {
  return mutateState((state) => {
    const rec = state.baselineCosts.find((b) => b.id === input.baselineId);
    if (!rec) throw new Error('Baseline record not found');
    rec.verifiedByAdmin = input.verified;
    rec.verifiedAt = input.verified ? new Date().toISOString() : null;
    addAudit(state, {
      companyId: rec.companyId,
      actorUsername: input.actorUsername,
      action: input.verified ? 'BASELINE_VERIFIED' : 'BASELINE_UNVERIFIED',
      entityType: 'BaselineCost',
      entityId: rec.id,
    });
    return rec;
  });
}

export function updateOutboxStatus(input: {
  outboxId: string;
  action: 'MARK_SENT' | 'RETRY' | 'DEAD_LETTER';
  actorUsername: string;
}): OutboxEvent {
  return mutateState((state) => {
    const evt = state.outboxEvents.find((e) => e.id === input.outboxId);
    if (!evt) throw new Error('Outbox event not found');
    if (input.action === 'MARK_SENT') {
      evt.status = 'SENT';
      evt.lastError = null;
    } else if (input.action === 'RETRY') {
      evt.status = 'PENDING';
      evt.retryCount += 1;
    } else {
      evt.status = 'DEAD_LETTER';
    }
    addAudit(state, {
      companyId: evt.companyId,
      actorUsername: input.actorUsername,
      action: `OUTBOX_${input.action}`,
      entityType: 'OutboxEvent',
      entityId: evt.id,
    });
    return evt;
  });
}

// Public route preview uses only canonical zone metadata and aggregate counts (never private hubs)
export function previewPublicCorridor(hubText: string, zoneText: string) {
  const state = readState();
  const qZone = zoneText.toLowerCase().trim();
  const matchedZone =
    state.zones.find(
      (z) =>
        z.isActive &&
        (z.name.toLowerCase().includes(qZone) || z.code.toLowerCase().includes(qZone)),
    ) ?? null;

  if (!matchedZone) {
    return {
      corridorsCount: 0,
      estimatedPerRiderInr: null,
      estimatedDistanceKm: null,
      zoneName: zoneText.trim() || 'Requested Zone',
      available: false,
    };
  }

  const zoneTrips = state.trips.filter(
    (t) => t.zoneId === matchedZone.id && t.status !== 'CANCELLED',
  );
  // Estimate from Bengaluru central hub reference (Whitefield EPIP centroid) without reading private hub records
  const refHub = { lat: 12.9716, lng: 77.7412 };
  const distKm = hubText.trim()
    ? estimateRoadKm(refHub, { lat: matchedZone.centroidLat, lng: matchedZone.centroidLng })
    : 12.0;

  const ratePaise = state.rateCards[0]?.ratePaise ?? 6500;
  const estPerRiderInr = Math.round(ratePaise / 100);

  return {
    corridorsCount: zoneTrips.length,
    estimatedPerRiderInr: estPerRiderInr,
    estimatedDistanceKm: distKm,
    zoneName: matchedZone.name,
    available: true,
    hubLat: refHub.lat,
    hubLng: refHub.lng,
    zoneId: matchedZone.id,
    zoneCode: matchedZone.code,
    zoneLat: matchedZone.centroidLat,
    zoneLng: matchedZone.centroidLng,
    zoneRadiusKm: matchedZone.radiusKm,
  };
}
