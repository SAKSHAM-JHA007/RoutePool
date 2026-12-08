import type { BaselineCost, Company, Invoice, RateCard, Trip, TripAllocation } from './types';

export type SavingsLabel = 'ACTUAL' | 'ESTIMATED' | 'NOT_AVAILABLE';

export interface SavingsSummary {
  baselinePaise: number | null;
  actualPaise: number;
  savingsPaise: number | null;
  savingsPercent: number | null;
  label: SavingsLabel;
}

/**
 * Splits total trip cost across participating companies in proportion to passenger-km,
 * honoring a configurable minimum charge per company allocation.
 */
export function allocateTripCosts(
  totalTripCostPaise: number,
  participants: Array<{
    companyId: string;
    demandId: string;
    passengers: number;
    distanceKm: number;
  }>,
  minCompanyChargePaise: number,
): Array<{
  companyId: string;
  demandId: string;
  passengerKm: number;
  allocatedCostPaise: number;
  shareRatio: number;
  minChargeApplied: boolean;
}> {
  if (participants.length === 0) return [];

  const withPkm = participants.map((p) => ({
    ...p,
    passengerKm: Math.max(0.1, Number((p.passengers * p.distanceKm).toFixed(2))),
  }));
  const totalPkm = withPkm.reduce((sum, p) => sum + p.passengerKm, 0);

  let allocatedSum = 0;
  const rows = withPkm.map((p) => {
    const shareRatio = totalPkm > 0 ? p.passengerKm / totalPkm : 1 / withPkm.length;
    const raw = Math.round(totalTripCostPaise * shareRatio);
    const minChargeApplied = raw < minCompanyChargePaise;
    const allocatedCostPaise = Math.max(minCompanyChargePaise, raw);
    allocatedSum += allocatedCostPaise;
    return {
      companyId: p.companyId,
      demandId: p.demandId,
      passengerKm: p.passengerKm,
      allocatedCostPaise,
      shareRatio: Number(shareRatio.toFixed(4)),
      minChargeApplied,
    };
  });

  const minFloorUsed = rows.some((r) => r.minChargeApplied);
  if (!minFloorUsed && rows.length > 0 && allocatedSum !== totalTripCostPaise) {
    rows[0].allocatedCostPaise += totalTripCostPaise - allocatedSum;
  }

  return rows;
}

export function resolveEffectiveRateCard(
  rateCards: RateCard[],
  companyId: string,
  atIso: string,
): RateCard | null {
  const atMs = new Date(atIso).getTime();
  const matching = rateCards
    .filter((rc) => {
      const fromMs = new Date(rc.effectiveFrom).getTime();
      const toMs = rc.effectiveTo ? new Date(rc.effectiveTo).getTime() : Infinity;
      return (
        (rc.companyId === companyId || rc.companyId === null) && atMs >= fromMs && atMs <= toMs
      );
    })
    .sort((a, b) => {
      if (a.companyId && !b.companyId) return -1;
      if (!a.companyId && b.companyId) return 1;
      return b.version - a.version;
    });
  return matching[0] ?? null;
}

/**
 * Generates an immutable GST invoice (9% CGST + 9% SGST = 18%, SAC 996412)
 * for a company's unbilled completed allocations.
 */
export function buildCompanyInvoice(params: {
  company: Company;
  trips: Trip[];
  allocations: TripAllocation[];
  existingInvoices: Invoice[];
  rateCards: RateCard[];
  issuedAtIso: string;
}): Invoice {
  const { company, trips, allocations, existingInvoices, issuedAtIso } = params;

  const billedAllocationIds = new Set(
    existingInvoices
      .filter((inv) => inv.companyId === company.id && inv.status !== 'VOID')
      .flatMap((inv) => inv.lines.map((l) => l.allocationId || l.tripId)),
  );

  const completedTripMap = new Map(
    trips.filter((t) => t.status === 'COMPLETED').map((t) => [t.id, t]),
  );

  const billableAllocations = allocations.filter(
    (a) =>
      a.companyId === company.id &&
      a.confirmStatus === 'CONFIRMED' &&
      completedTripMap.has(a.tripId) &&
      !billedAllocationIds.has(a.id) &&
      !billedAllocationIds.has(a.tripId),
  );

  if (billableAllocations.length === 0) {
    throw new Error('No unbilled completed trips available for this company');
  }

  const lines = billableAllocations.map((alloc) => {
    const trip = completedTripMap.get(alloc.tripId)!;
    const lineTotalPaise = alloc.allocatedCostPaise;
    const unitPricePaise = Math.round(lineTotalPaise / Math.max(1, alloc.allocatedPassengers));

    return {
      id: `line-${alloc.id.slice(0, 8)}`,
      allocationId: alloc.id,
      tripId: trip.id,
      tripCode: trip.tripCode,
      description: `Shared shuttle ${trip.tripCode} (${trip.shiftDate}) · ${alloc.allocatedPassengers} riders`,
      quantity: alloc.allocatedPassengers,
      unitPricePaise,
      lineTotalPaise,
    };
  });

  const subtotalPaise = lines.reduce((sum, l) => sum + l.lineTotalPaise, 0);
  const cgstPaise = Math.round(subtotalPaise * 0.09);
  const sgstPaise = Math.round(subtotalPaise * 0.09);
  const totalPaise = subtotalPaise + cgstPaise + sgstPaise;

  const nextSeq = existingInvoices.length + 1;
  const invoiceNumber = `RP-INV-${new Date(issuedAtIso).getUTCFullYear()}-${String(nextSeq).padStart(4, '0')}`;
  const dueDate = new Date(issuedAtIso);
  dueDate.setUTCDate(dueDate.getUTCDate() + 15);

  return {
    id: `inv-${crypto.randomUUID().slice(0, 8)}`,
    companyId: company.id,
    invoiceNumber,
    gstin: company.gstin,
    sacCode: '996412',
    subtotalPaise,
    cgstPaise,
    sgstPaise,
    totalPaise,
    status: 'ISSUED',
    issuedAt: issuedAtIso,
    dueAt: dueDate.toISOString(),
    lines,
  };
}

export function computeSavingsForAllocation(params: {
  allocation: TripAllocation;
  trip: Trip;
  baselines: BaselineCost[];
}): SavingsSummary {
  const { allocation, trip, baselines } = params;
  const matchingBaseline =
    baselines.find((b) => b.companyId === allocation.companyId && b.zoneId === trip.zoneId) ??
    baselines.find((b) => b.companyId === allocation.companyId && b.zoneId === null);

  if (!matchingBaseline) {
    return {
      baselinePaise: null,
      actualPaise: allocation.allocatedCostPaise,
      savingsPaise: null,
      savingsPercent: null,
      label: 'NOT_AVAILABLE',
    };
  }

  const baselinePaise =
    matchingBaseline.costPerPassengerPaise !== null
      ? matchingBaseline.costPerPassengerPaise * allocation.allocatedPassengers
      : (matchingBaseline.costPerTripPaise ?? 0);

  if (baselinePaise <= 0) {
    return {
      baselinePaise: null,
      actualPaise: allocation.allocatedCostPaise,
      savingsPaise: null,
      savingsPercent: null,
      label: 'NOT_AVAILABLE',
    };
  }

  const savingsPaise = baselinePaise - allocation.allocatedCostPaise;
  const savingsPercent = Number(((savingsPaise / baselinePaise) * 100).toFixed(1));
  const label: SavingsLabel =
    trip.status === 'COMPLETED' && matchingBaseline.verifiedByAdmin ? 'ACTUAL' : 'ESTIMATED';

  return {
    baselinePaise,
    actualPaise: allocation.allocatedCostPaise,
    savingsPaise,
    savingsPercent,
    label,
  };
}

/**
 * Aggregates savings strictly across allocations that have a documented baseline,
 * preventing unbaselined trips from distorting baseline vs actual ratios.
 */
export function aggregateSavings(summaries: SavingsSummary[]): {
  actualPaise: number;
  baselinePaise: number | null;
  savingsPaise: number | null;
  savingsPercent: number | null;
  label: SavingsLabel;
} {
  const comparable = summaries.filter(
    (s) => s.label !== 'NOT_AVAILABLE' && s.baselinePaise !== null,
  );
  const allActualPaise = summaries.reduce((sum, s) => sum + s.actualPaise, 0);

  if (comparable.length === 0) {
    return {
      actualPaise: allActualPaise,
      baselinePaise: null,
      savingsPaise: null,
      savingsPercent: null,
      label: 'NOT_AVAILABLE',
    };
  }

  const compActual = comparable.reduce((sum, s) => sum + s.actualPaise, 0);
  const compBaseline = comparable.reduce((sum, s) => sum + (s.baselinePaise ?? 0), 0);
  const savingsPaise = compBaseline - compActual;
  const savingsPercent =
    compBaseline > 0 ? Number(((savingsPaise / compBaseline) * 100).toFixed(1)) : null;
  const label: SavingsLabel = comparable.every((s) => s.label === 'ACTUAL')
    ? 'ACTUAL'
    : 'ESTIMATED';

  return {
    actualPaise: compActual,
    baselinePaise: compBaseline,
    savingsPaise,
    savingsPercent,
    label,
  };
}
