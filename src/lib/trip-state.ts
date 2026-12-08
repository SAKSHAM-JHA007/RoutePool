import type { Driver, Trip, TripAllocation, TripStatus, Vehicle } from './types';

const ALLOWED_TRANSITIONS: Record<TripStatus, TripStatus[]> = {
  PROPOSED: ['AWAITING_COMPANY_CONFIRMATION', 'CANCELLED'],
  AWAITING_COMPANY_CONFIRMATION: ['CONFIRMED', 'PROPOSED', 'CANCELLED'],
  CONFIRMED: ['VEHICLE_ASSIGNED', 'CANCELLED'],
  VEHICLE_ASSIGNED: ['DRIVER_ASSIGNED', 'CANCELLED'],
  DRIVER_ASSIGNED: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['RETURN_JOURNEY', 'COMPLETED', 'CANCELLED'],
  RETURN_JOURNEY: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export function assertLegalTransition(
  trip: Trip,
  nextStatus: TripStatus,
  allocations: TripAllocation[],
): void {
  const allowed = ALLOWED_TRANSITIONS[trip.status] ?? [];
  if (!allowed.includes(nextStatus)) {
    throw new Error(`Illegal trip transition: ${trip.status} -> ${nextStatus}`);
  }

  if (nextStatus === 'CONFIRMED') {
    const activeAllocs = allocations.filter(
      (a) => a.tripId === trip.id && a.confirmStatus !== 'REJECTED',
    );
    if (activeAllocs.length === 0 || !activeAllocs.every((a) => a.confirmStatus === 'CONFIRMED')) {
      throw new Error('Cannot confirm trip until all active participating companies confirm');
    }
  }

  if (nextStatus === 'IN_PROGRESS') {
    if (!trip.vehicleId || !trip.driverId || !trip.adminApproved) {
      throw new Error(
        'Cannot dispatch trip (IN_PROGRESS) without assigned vehicle, driver, and admin approval',
      );
    }
  }

  if (nextStatus === 'COMPLETED' && trip.status === 'IN_PROGRESS' && trip.returnPooled) {
    throw new Error('Pooled return trip must complete RETURN_JOURNEY before COMPLETED');
  }
}

function windowsOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return (
    new Date(aStart).getTime() < new Date(bEnd).getTime() &&
    new Date(bStart).getTime() < new Date(aEnd).getTime()
  );
}

function tripLegs(t: Trip): Array<[string, string]> {
  const legs: Array<[string, string]> = [[t.outboundStartUtc, t.outboundEndUtc]];
  if (t.returnStartUtc && t.returnEndUtc) {
    legs.push([t.returnStartUtc, t.returnEndUtc]);
  }
  return legs;
}

function assertNoTimeConflict(
  trip: Trip,
  allTrips: Trip[],
  predicate: (other: Trip) => boolean,
  label: string,
): void {
  const targetLegs = tripLegs(trip);
  const conflict = allTrips.find((other) => {
    if (
      other.id === trip.id ||
      other.status === 'CANCELLED' ||
      other.status === 'COMPLETED' ||
      !predicate(other)
    ) {
      return false;
    }
    return tripLegs(other).some(([oStart, oEnd]) =>
      targetLegs.some(([tStart, tEnd]) => windowsOverlap(oStart, oEnd, tStart, tEnd)),
    );
  });

  if (conflict) {
    throw new Error(`${label} is already assigned to overlapping trip ${conflict.tripCode}`);
  }
}

export function assertVehicleAssignable(params: {
  vehicle: Vehicle;
  trip: Trip;
  allTrips: Trip[];
}): void {
  const { vehicle, trip, allTrips } = params;
  if (vehicle.status !== 'ACTIVE') {
    throw new Error(`Vehicle ${vehicle.regNumber} is ${vehicle.status} and cannot be assigned`);
  }
  if (vehicle.insuranceExpiresOn < trip.shiftDate) {
    throw new Error(
      `Vehicle ${vehicle.regNumber} insurance expired on ${vehicle.insuranceExpiresOn}`,
    );
  }
  if (vehicle.permitExpiresOn < trip.shiftDate) {
    throw new Error(`Vehicle ${vehicle.regNumber} permit expired on ${vehicle.permitExpiresOn}`);
  }
  if (vehicle.passengerCapacity < trip.totalPassengers) {
    throw new Error(
      `Vehicle ${vehicle.regNumber} capacity (${vehicle.passengerCapacity}) is smaller than trip riders (${trip.totalPassengers})`,
    );
  }
  if (vehicle.twoWheelerCapacity < trip.totalTwoWheelers) {
    throw new Error(`Vehicle ${vehicle.regNumber} lacks required two-wheeler capacity`);
  }

  assertNoTimeConflict(
    trip,
    allTrips,
    (other) => other.vehicleId === vehicle.id,
    `Vehicle ${vehicle.regNumber}`,
  );
}

export function assertDriverAssignable(params: {
  driver: Driver;
  trip: Trip;
  allTrips: Trip[];
}): void {
  const { driver, trip, allTrips } = params;
  if (driver.status === 'OFF_DUTY' || driver.status === 'INACTIVE') {
    throw new Error(`Driver ${driver.username} is ${driver.status}`);
  }
  if (driver.licenseExpiresOn < trip.shiftDate) {
    throw new Error(`Driver ${driver.username} license expired on ${driver.licenseExpiresOn}`);
  }

  assertNoTimeConflict(
    trip,
    allTrips,
    (other) => other.driverId === driver.id,
    `Driver ${driver.username}`,
  );
}
