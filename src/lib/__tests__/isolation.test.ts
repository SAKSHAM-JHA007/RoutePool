import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  addPassengerToAllocation,
  decideProposal,
  executeMatchingEngine,
  getAdminOverview,
  getCompanyOverview,
  getDriverOverview,
  getPartnerOverview,
  mutateState,
  previewPublicCorridor,
  resetDemoState,
  respondToAllocation,
  setCompanyStatus,
  updateDriverTripProgress,
  updateOrCancelCompanyDemand,
} from '@/lib/store';

const C1_ID = '22222222-2222-4222-8222-222222222001';
const C2_ID = '22222222-2222-4222-8222-222222222002';
const D1_ID = '77777777-7777-4777-8777-777777777001';
const D2_ID = '77777777-7777-4777-8777-777777777002';
const DELB1_UID = '33333333-3333-4333-8333-333333333021';

describe('Multi-tenant isolation, anonymization & privacy retention', () => {
  let tmpFile = '';

  beforeEach(() => {
    tmpFile = path.join(os.tmpdir(), `routepool-iso-${crypto.randomUUID()}.json`);
    process.env.ROUTEPOOL_STATE_FILE = tmpFile;
    resetDemoState();
  });

  afterEach(() => {
    delete process.env.ROUTEPOOL_STATE_FILE;
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  });

  it('prevents Company A from mutating Company B demands or allocations', () => {
    expect(() =>
      updateOrCancelCompanyDemand({
        companyId: C1_ID,
        demandId: 'dem-tom-c2',
        action: 'CANCEL',
        actorUsername: 'company1',
      }),
    ).toThrow('Demand not found for this company');

    expect(() =>
      respondToAllocation({
        companyId: C1_ID,
        allocationId: 'alloc-8841-c2',
        action: 'CONFIRM',
        actorUsername: 'company1',
      }),
    ).toThrow('Allocation not found for this company');
  });

  it('strips competitor company names, hubs, and riders from overview AND allocation responses', () => {
    const c1Overview = getCompanyOverview(C1_ID);
    const serialized = JSON.stringify(c1Overview);
    expect(serialized).not.toContain('QuickDrop Express');
    expect(serialized).not.toContain('UrbanFleet 3PL');
    expect(serialized).not.toContain('QD-2104');
    expect(serialized).not.toContain('UF-8831');

    const c2Overview = getCompanyOverview(C2_ID);
    expect(JSON.stringify(c2Overview)).not.toContain('SwiftCart Logistics');

    // Allocation response must also redact rival stops
    const match = executeMatchingEngine('admin1');
    decideProposal({
      tripId: match.createdTrips[0].id,
      decision: 'APPROVE',
      actorUsername: 'admin1',
    });
    const c1Alloc = match.createdAllocations.find((a) => a.companyId === C1_ID)!;
    const allocRes = respondToAllocation({
      companyId: C1_ID,
      allocationId: c1Alloc.id,
      action: 'CONFIRM',
      actorUsername: 'company1',
    });
    const allocJson = JSON.stringify(allocRes);
    expect(allocJson).not.toContain('QuickDrop Express');
    expect(allocJson).not.toContain('Hoodi Fulfillment Point');
  });

  it('isolates partner rider codes by companyId and blocks rides when company suspended', () => {
    // Company 2 registering a passenger with SC-4092 must not show up in Company 1 partner delb1
    addPassengerToAllocation({
      companyId: C2_ID,
      allocationId: 'alloc-8841-c2',
      riderCode: 'SC-4092',
      firstName: 'Impersonator',
      phone: '+919800099999',
      actorUsername: 'company2',
    });

    const delb1View = getPartnerOverview(DELB1_UID);
    expect(delb1View.activeRide?.pickupHubName).toContain('Whitefield Mother Hub');
    expect(delb1View.activeRide?.plannedDistanceKm).toBeTypeOf('number');
    expect(delb1View.companyName).toBe('SwiftCart Logistics');

    setCompanyStatus({
      companyId: C1_ID,
      status: 'SUSPENDED',
      reason: 'Payment overdue',
      actorUsername: 'admin1',
    });

    expect(() =>
      updateOrCancelCompanyDemand({
        companyId: C1_ID,
        demandId: 'dem-tom-c1',
        action: 'EDIT',
        passengerCount: 5,
        actorUsername: 'company1',
      }),
    ).toThrow('SUSPENDED');

    expect(getPartnerOverview(DELB1_UID).activeRide).toBeNull();
  });

  it('scopes driver trips, hides commercial costs, and removes manifest post-completion', () => {
    const d2Overview = getDriverOverview(D2_ID);
    expect(d2Overview.activeTrips.some((t) => t.id === 'trip-8841')).toBe(false);
    expect(d2Overview.completedTrips[0].manifest).toEqual([]);
    expect(JSON.stringify(d2Overview)).not.toContain('estimatedTotalCostPaise');

    const d1Overview = getDriverOverview(D1_ID);
    expect(d1Overview.activeTrips[0].manifest.length).toBeGreaterThan(0);
    expect(d1Overview.activeTrips[0].pickupSequence[0].lat).toBeTypeOf('number');
    expect(d1Overview.activeTrips[0].pickupSequence[0].lng).toBeTypeOf('number');
    expect(d1Overview.activeTrips[0].zoneLat).toBeTypeOf('number');
    expect(d1Overview.activeTrips[0].zoneLng).toBeTypeOf('number');

    const partnerRide = getPartnerOverview(DELB1_UID).activeRide;
    expect(partnerRide?.pickupLat).toBeTypeOf('number');
    expect(partnerRide?.pickupLng).toBeTypeOf('number');
    expect(partnerRide?.dropLat).toBeTypeOf('number');
    expect(partnerRide?.dropLng).toBeTypeOf('number');
    expect(partnerRide?.zoneId).toBeTruthy();

    expect(() =>
      updateDriverTripProgress({
        driverId: D2_ID,
        tripId: 'trip-8841',
        action: 'START_TRIP',
        actorUsername: 'rpdrivr2',
      }),
    ).toThrow('Forbidden');

    // Public preview does not fall back to private hubs on unknown query
    const unknownPreview = previewPublicCorridor('Secret Hub', 'NonExistentZone');
    expect(unknownPreview.available).toBe(false);
    expect(unknownPreview.corridorsCount).toBe(0);

    const publicPreview = previewPublicCorridor('Secret Hub', 'Koramangala');
    expect(publicPreview.available).toBe(true);
    expect(publicPreview.hubLat).toBe(12.9716);
    expect(publicPreview.hubLng).toBe(77.7412);
    expect(publicPreview.zoneId).toBeTruthy();
    expect(publicPreview.zoneLat).toBeTypeOf('number');
    expect(publicPreview.zoneLng).toBeTypeOf('number');
    expect(JSON.stringify(publicPreview)).not.toContain('Whitefield Mother Hub');
  });

  it('calculates decongestion and CO2 estimates from only the company own confirmed pool', () => {
    mutateState((state) => {
      state.trips.forEach((trip) => {
        trip.status = 'CANCELLED';
      });
      state.allocations.forEach((allocation) => {
        allocation.confirmStatus = 'REJECTED';
      });
      const allocation = state.allocations.find((item) => item.companyId === C1_ID)!;
      const trip = state.trips.find((item) => item.id === allocation.tripId)!;
      trip.status = 'IN_PROGRESS';
      trip.totalPassengers = 6;
      trip.totalTwoWheelers = 2;
      trip.plannedDistanceKm = 10;
      allocation.confirmStatus = 'CONFIRMED';
      allocation.allocatedPassengers = 6;
      allocation.allocatedTwoWheelers = 2;
    });

    expect(getAdminOverview().kpis).toMatchObject({
      soloVehiclesRemoved: 5,
      estimatedCo2SavedKg: 6.9,
    });
    expect(getCompanyOverview(C1_ID).kpis).toMatchObject({
      soloVehiclesRemoved: 5,
      estimatedCo2SavedKg: 6.9,
    });
    expect(getCompanyOverview(C2_ID).kpis).toMatchObject({
      soloVehiclesRemoved: 0,
      estimatedCo2SavedKg: 0,
    });
  });

  it('records driver delay reports as active trip events for the admin control tower', () => {
    const driverOverview = getDriverOverview(D1_ID);
    const trip = driverOverview.activeTrips[0];
    expect(trip).toBeDefined();

    updateDriverTripProgress({
      driverId: D1_ID,
      tripId: trip.id,
      action: 'REPORT_DELAY',
      note: 'Traffic backup on ORR',
      actorUsername: driverOverview.driver.username,
    });

    const adminState = getAdminOverview().state;
    expect(adminState.tripEvents[0]).toMatchObject({
      tripId: trip.id,
      note: 'DELAY / ISSUE: Traffic backup on ORR',
    });
    expect(adminState.outboxEvents[0]?.eventType).toBe('RP-05.trip.delay_reported');
  });
});
