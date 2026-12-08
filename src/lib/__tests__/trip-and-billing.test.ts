import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  aggregateSavings,
  allocateTripCosts,
  buildCompanyInvoice,
  computeSavingsForAllocation,
} from '@/lib/billing';
import { createSeedState } from '@/lib/seed-data';
import {
  addPassengerToAllocation,
  decideProposal,
  executeMatchingEngine,
  recordInvoicePayment,
  resetDemoState,
  respondToAllocation,
  updateOrCancelCompanyDemand,
} from '@/lib/store';
import {
  assertDriverAssignable,
  assertLegalTransition,
  assertVehicleAssignable,
} from '@/lib/trip-state';

describe('Trip state machine, fleet safety, and billing/savings', () => {
  let tmpFile = '';

  beforeEach(() => {
    tmpFile = path.join(os.tmpdir(), `routepool-trip-${crypto.randomUUID()}.json`);
    process.env.ROUTEPOOL_STATE_FILE = tmpFile;
    resetDemoState();
  });

  afterEach(() => {
    delete process.env.ROUTEPOOL_STATE_FILE;
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  });

  it('rejects illegal transitions, expired insurance, and return-window overlaps', () => {
    const state = createSeedState();
    const trip = state.trips[0];
    expect(() => assertLegalTransition(trip, 'COMPLETED', state.allocations)).toThrow(
      'Illegal trip transition',
    );

    const expiredVehicle = { ...state.vehicles[1], insuranceExpiresOn: '2020-01-01' };
    expect(() =>
      assertVehicleAssignable({
        vehicle: expiredVehicle,
        trip: { ...trip, id: 'other', vehicleId: null },
        allTrips: state.trips,
      }),
    ).toThrow('insurance expired');

    // Return-leg only overlap must also block driver assignment
    const returnOnlyOverlap = {
      ...trip,
      id: 'trip-return-overlap',
      tripCode: 'TRP-9999',
      driverId: null,
      outboundStartUtc: new Date(new Date(trip.outboundEndUtc).getTime() + 60_000).toISOString(),
      outboundEndUtc: new Date(new Date(trip.outboundEndUtc).getTime() + 120_000).toISOString(),
      returnStartUtc: trip.returnStartUtc,
      returnEndUtc: trip.returnEndUtc,
    };
    expect(() =>
      assertDriverAssignable({
        driver: state.drivers[0],
        trip: returnOnlyOverlap,
        allTrips: state.trips,
      }),
    ).toThrow('already assigned to overlapping trip');
  });

  it('revalidates 3->2 company trip cleanly without deadlock and blocks re-confirming rejected allocations', () => {
    const match = executeMatchingEngine('admin1');
    const proposed = match.createdTrips[0];
    decideProposal({ tripId: proposed.id, decision: 'APPROVE', actorUsername: 'admin1' });

    const allocs = match.createdAllocations;
    // Company 1 confirms first, then Company 3 rejects -> Company 1 must reset to PENDING for updated fare
    respondToAllocation({
      companyId: allocs[0].companyId,
      allocationId: allocs[0].id,
      action: 'CONFIRM',
      actorUsername: 'company1',
    });
    const afterC3Reject = respondToAllocation({
      companyId: allocs[2].companyId,
      allocationId: allocs[2].id,
      action: 'REJECT',
      reason: 'Shift cancelled',
      actorUsername: 'company3',
    });
    expect(afterC3Reject.tripSummary.status).toBe('AWAITING_COMPANY_CONFIRMATION');

    // Re-confirming rejected allocation must be blocked
    expect(() =>
      respondToAllocation({
        companyId: allocs[2].companyId,
        allocationId: allocs[2].id,
        action: 'CONFIRM',
        actorUsername: 'company3',
      }),
    ).toThrow('already REJECTED');

    // Company 1 & Company 2 confirm updated costs -> trip transitions cleanly to CONFIRMED (no deadlock!)
    respondToAllocation({
      companyId: allocs[0].companyId,
      allocationId: allocs[0].id,
      action: 'CONFIRM',
      actorUsername: 'company1',
    });
    const finalConfirm = respondToAllocation({
      companyId: allocs[1].companyId,
      allocationId: allocs[1].id,
      action: 'CONFIRM',
      actorUsername: 'company2',
    });
    expect(finalConfirm.tripSummary.status).toBe('CONFIRMED');

    // Matched/Proposed/Confirmed demands cannot be cancelled via demand PATCH
    expect(() =>
      updateOrCancelCompanyDemand({
        companyId: allocs[0].companyId,
        demandId: allocs[0].demandId,
        action: 'CANCEL',
        actorUsername: 'company1',
      }),
    ).toThrow('Cannot cancel demand');
  });

  it('cancels trip when <2 companies remain and enforces passenger/payment limits', () => {
    const match = executeMatchingEngine('admin1');
    decideProposal({
      tripId: match.createdTrips[0].id,
      decision: 'APPROVE',
      actorUsername: 'admin1',
    });
    const allocs = match.createdAllocations;
    respondToAllocation({
      companyId: allocs[0].companyId,
      allocationId: allocs[0].id,
      action: 'REJECT',
      actorUsername: 'company1',
    });
    const res2 = respondToAllocation({
      companyId: allocs[1].companyId,
      allocationId: allocs[1].id,
      action: 'REJECT',
      actorUsername: 'company2',
    });
    expect(res2.tripSummary.status).toBe('CANCELLED');

    // Passenger seat cap check
    const pax1 = addPassengerToAllocation({
      companyId: '22222222-2222-4222-8222-222222222003',
      allocationId: 'alloc-8841-c3',
      riderCode: 'UF-9001',
      firstName: 'Test',
      phone: '+919845099901',
      actorUsername: 'company3',
    });
    expect(pax1.boardingPin).toMatch(/^\d{4}$/);

    // Payment guards on PAID invoice
    recordInvoicePayment({
      invoiceId: 'inv-0001',
      amountPaise: 62933,
      reference: 'NEFT-1001',
      actorUsername: 'admin1',
    });
    expect(() =>
      recordInvoicePayment({
        invoiceId: 'inv-0001',
        amountPaise: 100,
        reference: 'NEFT-1002',
        actorUsername: 'admin1',
      }),
    ).toThrow('PAID invoice');
  });

  it('computes proportional allocation, GST invoices, and comparable savings accurately', () => {
    const split = allocateTripCosts(
      100000,
      [
        { companyId: 'c1', demandId: 'd1', passengers: 10, distanceKm: 10 },
        { companyId: 'c2', demandId: 'd2', passengers: 10, distanceKm: 20 },
      ],
      10000,
    );
    expect(split[0].allocatedCostPaise).toBe(33333);
    expect(split[1].allocatedCostPaise).toBe(66667);

    const state = createSeedState();
    const trip8810 = state.trips.find((t) => t.id === 'trip-8810')!;
    const s1 = computeSavingsForAllocation({
      allocation: state.allocations.find((a) => a.id === 'alloc-8810-c1')!,
      trip: trip8810,
      baselines: state.baselineCosts,
    });
    const sMissing = computeSavingsForAllocation({
      allocation: state.allocations.find((a) => a.id === 'alloc-8841-c3')!,
      trip: state.trips[0],
      baselines: state.baselineCosts,
    });
    expect(s1.label).toBe('ACTUAL');
    expect(sMissing.label).toBe('NOT_AVAILABLE');

    // aggregateSavings must not mix unbaselined actualPaise into comparable savings
    const agg = aggregateSavings([s1, sMissing]);
    expect(agg.actualPaise).toBe(s1.actualPaise);
    expect(agg.baselinePaise).toBe(s1.baselinePaise);

    const company2 = state.companies.find((c) => c.code === 'company2')!;
    const inv = buildCompanyInvoice({
      company: company2,
      trips: state.trips,
      allocations: state.allocations,
      existingInvoices: state.invoices,
      rateCards: state.rateCards,
      issuedAtIso: new Date().toISOString(),
    });
    expect(inv.subtotalPaise).toBe(42667);
    expect(inv.totalPaise).toBe(inv.subtotalPaise + inv.cgstPaise + inv.sgstPaise);
  });
});
