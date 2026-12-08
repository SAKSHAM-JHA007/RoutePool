import { describe, expect, it } from 'vitest';
import { estimateTravelMins } from '@/lib/geo';
import { runRuleBasedMatching } from '@/lib/matching';
import { createSeedState } from '@/lib/seed-data';
import { istDateAndTimeToUtcIso, todayIstDateString } from '@/lib/time';

describe('Rule-based matching engine (PRD Section 7)', () => {
  it('clusters compatible tomorrow demands from seed, is idempotent, and allows rejected re-match', () => {
    const state = createSeedState();
    const first = runRuleBasedMatching({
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

    expect(first.createdTrips.length).toBe(1);
    expect(first.createdTrips[0].totalPassengers).toBe(21);
    expect(first.createdTrips[0].matchingChecks.every((c) => c.passed)).toBe(true);
    expect(first.createdAllocations.length).toBe(3);

    // Re-running with created allocations & updated demand statuses produces zero duplicates
    const updatedDemands = state.demands.map((d) =>
      first.matchedDemandIds.includes(d.id) ? { ...d, status: 'MATCHED' as const } : d,
    );
    const second = runRuleBasedMatching({
      demands: updatedDemands,
      companies: state.companies,
      hubs: state.hubs,
      zones: state.zones,
      vehicleTypes: state.vehicleTypes,
      baselines: state.baselineCosts,
      existingTrips: [...state.trips, ...first.createdTrips],
      existingAllocations: [...state.allocations, ...first.createdAllocations],
      settings: state.settings,
    });
    expect(second.createdTrips.length).toBe(0);

    // Rejected allocation + PENDING demand becomes eligible again
    const rejectedAllocs = first.createdAllocations.map((a) => ({
      ...a,
      confirmStatus: 'REJECTED' as const,
    }));
    const rematch = runRuleBasedMatching({
      demands: state.demands,
      companies: state.companies,
      hubs: state.hubs,
      zones: state.zones,
      vehicleTypes: state.vehicleTypes,
      baselines: state.baselineCosts,
      existingTrips: [...state.trips, ...first.createdTrips],
      existingAllocations: [...state.allocations, ...rejectedAllocs],
      settings: state.settings,
    });
    expect(rematch.createdTrips.length).toBe(1);
  });

  it('produces no proposal for non-adjacent zones or zero-distance travel inflation', () => {
    expect(estimateTravelMins(0)).toBe(0);

    const state = createSeedState();
    const d1 = state.demands.find((d) => d.id === 'dem-tom-c1')!;
    const d2 = {
      ...state.demands.find((d) => d.id === 'dem-tom-c2')!,
      zoneId: '11111111-1111-4111-8111-111111111004', // Whitefield (not adjacent to HSR)
    };

    const res = runRuleBasedMatching({
      demands: [d1, d2],
      companies: state.companies,
      hubs: state.hubs,
      zones: state.zones,
      vehicleTypes: state.vehicleTypes,
      baselines: state.baselineCosts,
      existingTrips: [],
      existingAllocations: [],
      settings: state.settings,
    });
    expect(res.createdTrips.length).toBe(0);
  });

  it('enforces 15-minute pickup window overlap boundary and Check 8 min-charge baseline guard', () => {
    const state = createSeedState();
    const tomorrow = todayIstDateString(new Date(Date.now() + 86400_000));
    const d1 = {
      ...state.demands.find((d) => d.id === 'dem-tom-c1')!,
      earliestPickupUtc: istDateAndTimeToUtcIso(tomorrow, '06:00'),
      preferredPickupUtc: istDateAndTimeToUtcIso(tomorrow, '06:15'),
      latestPickupUtc: istDateAndTimeToUtcIso(tomorrow, '06:30'),
    };
    const d2Only14m = {
      ...state.demands.find((d) => d.id === 'dem-tom-c2')!,
      earliestPickupUtc: istDateAndTimeToUtcIso(tomorrow, '06:16'),
      preferredPickupUtc: istDateAndTimeToUtcIso(tomorrow, '06:30'),
      latestPickupUtc: istDateAndTimeToUtcIso(tomorrow, '06:45'),
    };

    const failRun = runRuleBasedMatching({
      demands: [d1, d2Only14m],
      companies: state.companies,
      hubs: state.hubs,
      zones: state.zones,
      vehicleTypes: state.vehicleTypes,
      baselines: state.baselineCosts,
      existingTrips: [],
      existingAllocations: [],
      settings: state.settings,
    });
    expect(failRun.createdTrips.length).toBe(0);

    // 2 passengers * ₹95 baseline = ₹190 max, but minCompanyChargePaise is ₹500 -> Check 8 rejects
    const d1Tiny = { ...state.demands.find((d) => d.id === 'dem-tom-c1')!, passengerCount: 2 };
    const d2Normal = state.demands.find((d) => d.id === 'dem-tom-c2')!;
    const minChargeFail = runRuleBasedMatching({
      demands: [d1Tiny, d2Normal],
      companies: state.companies,
      hubs: state.hubs,
      zones: state.zones,
      vehicleTypes: state.vehicleTypes,
      baselines: state.baselineCosts,
      existingTrips: [],
      existingAllocations: [],
      settings: state.settings,
    });
    expect(minChargeFail.createdTrips.length).toBe(0);
  });

  it('rejects capacity off-by-one and excludes suspended companies & unsupported two-wheelers', () => {
    const state = createSeedState();
    const d1 = { ...state.demands.find((d) => d.id === 'dem-tom-c1')!, passengerCount: 15 };
    const d2 = { ...state.demands.find((d) => d.id === 'dem-tom-c2')!, passengerCount: 10 }; // 25 > max 24

    const capFail = runRuleBasedMatching({
      demands: [d1, d2],
      companies: state.companies,
      hubs: state.hubs,
      zones: state.zones,
      vehicleTypes: state.vehicleTypes,
      baselines: state.baselineCosts,
      existingTrips: [],
      existingAllocations: [],
      settings: state.settings,
    });
    expect(capFail.createdTrips.length).toBe(0);

    const suspendedCompanies = state.companies.map((c) =>
      c.code === 'company2' ? { ...c, status: 'SUSPENDED' as const } : c,
    );
    const d1Small = state.demands.find((d) => d.id === 'dem-tom-c1')!;
    const d2Small = state.demands.find((d) => d.id === 'dem-tom-c2')!;
    const suspRun = runRuleBasedMatching({
      demands: [d1Small, d2Small],
      companies: suspendedCompanies,
      hubs: state.hubs,
      zones: state.zones,
      vehicleTypes: state.vehicleTypes,
      baselines: state.baselineCosts,
      existingTrips: [],
      existingAllocations: [],
      settings: state.settings,
    });
    expect(suspRun.createdTrips.length).toBe(0);
    expect(suspRun.excludedDemands.some((e) => e.demandId === d2Small.id)).toBe(true);

    const paxOnlyVehicles = state.vehicleTypes.filter((v) => v.twoWheelerCapacity === 0);
    const bikeDemand = { ...d1Small, twoWheelerCount: 2 };
    const bikeRun = runRuleBasedMatching({
      demands: [bikeDemand, d2Small],
      companies: state.companies,
      hubs: state.hubs,
      zones: state.zones,
      vehicleTypes: paxOnlyVehicles,
      baselines: state.baselineCosts,
      existingTrips: [],
      existingAllocations: [],
      settings: state.settings,
    });
    expect(bikeRun.createdTrips.length).toBe(0);
    expect(bikeRun.excludedDemands.some((e) => e.demandId === bikeDemand.id)).toBe(true);
  });
});
