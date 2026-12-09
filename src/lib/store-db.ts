import type { Prisma, PrismaClient } from '@prisma/client';
import { DEMO_ACCOUNTS } from './demo-accounts';
import { getPrismaClient } from './prisma';
import { createSeedState } from './seed-data';
import { readState, writeState } from './store';
import type { MatchingCheckResult, PickupStop, RoutePoolState, TripAllocation } from './types';

const globalForDbSync = globalThis as typeof globalThis & {
  __routePoolDbRetryAt?: number;
};

export function isDatabasePersistenceEnabled(): boolean {
  if (process.env.ROUTEPOOL_FORCE_DB === '1') return Boolean(process.env.DATABASE_URL);
  if (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') return false;
  if (!process.env.DATABASE_URL) return false;
  return (
    !globalForDbSync.__routePoolDbRetryAt || Date.now() >= globalForDbSync.__routePoolDbRetryAt
  );
}

function asJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function buildSettingRows(state: RoutePoolState) {
  return [
    { key: 'matching.min_pickup_overlap_mins', value: state.settings.minPickupOverlapMins },
    { key: 'matching.max_hub_distance_km', value: state.settings.maxHubDistanceKm },
    { key: 'matching.max_detour_percent', value: state.settings.maxDetourPercent },
    { key: 'matching.max_detour_mins', value: state.settings.maxDetourMins },
    { key: 'matching.cutoff_ist_hhmm', value: state.settings.cutoffIstHhmm },
    { key: 'trip.confirmation_window_mins', value: state.settings.confirmationWindowMins },
    { key: 'billing.min_company_charge_paise', value: state.settings.minCompanyChargePaise },
  ];
}

function parseSettings(
  rows: Array<{ key: string; value: Prisma.JsonValue }>,
  fallback: RoutePoolState['settings'],
): RoutePoolState['settings'] {
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const num = (key: string, def: number) => {
    const v = byKey.get(key);
    return typeof v === 'number' ? v : Number(v ?? def) || def;
  };
  const str = (key: string, def: string) => {
    const v = byKey.get(key);
    return typeof v === 'string' ? v : def;
  };
  return {
    minPickupOverlapMins: num('matching.min_pickup_overlap_mins', fallback.minPickupOverlapMins),
    maxHubDistanceKm: num('matching.max_hub_distance_km', fallback.maxHubDistanceKm),
    maxDetourPercent: num('matching.max_detour_percent', fallback.maxDetourPercent),
    maxDetourMins: num('matching.max_detour_mins', fallback.maxDetourMins),
    cutoffIstHhmm: str('matching.cutoff_ist_hhmm', fallback.cutoffIstHhmm),
    confirmationWindowMins: num('trip.confirmation_window_mins', fallback.confirmationWindowMins),
    minCompanyChargePaise: num('billing.min_company_charge_paise', fallback.minCompanyChargePaise),
  };
}

export async function syncStateToPostgres(
  prisma: PrismaClient,
  state: RoutePoolState,
): Promise<void> {
  await prisma.$transaction(
    async (tx) => {
      for (const s of buildSettingRows(state)) {
        await tx.setting.upsert({
          where: { key: s.key },
          create: { key: s.key, value: asJson(s.value) },
          update: { value: asJson(s.value), updatedAt: new Date() },
        });
      }

      for (const z of state.zones) {
        await tx.deliveryZone.upsert({
          where: { id: z.id },
          create: {
            id: z.id,
            code: z.code,
            name: z.name,
            city: z.city,
            centroidLat: z.centroidLat,
            centroidLng: z.centroidLng,
            radiusKm: z.radiusKm,
            adjacentZoneCodes: z.adjacentZoneCodes,
            standardDwellMins: z.standardDwellMins,
            isActive: z.isActive,
          },
          update: {
            code: z.code,
            name: z.name,
            city: z.city,
            centroidLat: z.centroidLat,
            centroidLng: z.centroidLng,
            radiusKm: z.radiusKm,
            adjacentZoneCodes: z.adjacentZoneCodes,
            standardDwellMins: z.standardDwellMins,
            isActive: z.isActive,
          },
        });
      }

      for (const c of state.companies) {
        await tx.company.upsert({
          where: { id: c.id },
          create: {
            id: c.id,
            code: c.code,
            legalName: c.legalName,
            tradeName: c.tradeName,
            gstin: c.gstin,
            contactEmail: c.contactEmail,
            contactPhone: c.contactPhone,
            billingModel: c.billingModel,
            status: c.status,
            statusReason: c.statusReason,
            createdAt: new Date(c.createdAt),
          },
          update: {
            code: c.code,
            legalName: c.legalName,
            tradeName: c.tradeName,
            gstin: c.gstin,
            contactEmail: c.contactEmail,
            contactPhone: c.contactPhone,
            billingModel: c.billingModel,
            status: c.status,
            statusReason: c.statusReason,
          },
        });
      }

      const companyIds = new Set(state.companies.map((c) => c.id));
      for (const acc of DEMO_ACCOUNTS) {
        await tx.user.upsert({
          where: { id: acc.userId },
          create: {
            id: acc.userId,
            companyId: acc.companyId && companyIds.has(acc.companyId) ? acc.companyId : null,
            username: acc.username,
            fullName: acc.fullName,
            role: acc.role,
            riderCode: acc.riderCode ?? null,
          },
          update: {
            fullName: acc.fullName,
            role: acc.role,
            riderCode: acc.riderCode ?? null,
          },
        });
      }

      for (const h of state.hubs) {
        await tx.hub.upsert({
          where: { id: h.id },
          create: {
            id: h.id,
            companyId: h.companyId,
            name: h.name,
            address: h.address,
            lat: h.lat,
            lng: h.lng,
            supervisorName: h.supervisorName,
            supervisorPhone: h.supervisorPhone,
            isActive: h.isActive,
          },
          update: {
            companyId: h.companyId,
            name: h.name,
            address: h.address,
            lat: h.lat,
            lng: h.lng,
            supervisorName: h.supervisorName,
            supervisorPhone: h.supervisorPhone,
            isActive: h.isActive,
          },
        });
      }

      for (const vt of state.vehicleTypes) {
        await tx.vehicleType.upsert({
          where: { id: vt.id },
          create: {
            id: vt.id,
            code: vt.code,
            name: vt.name,
            passengerCapacity: vt.passengerCapacity,
            twoWheelerCapacity: vt.twoWheelerCapacity,
            dwellBufferMins: vt.dwellBufferMins,
            baseCostPerKmPaise: vt.baseCostPerKmPaise,
          },
          update: {
            code: vt.code,
            name: vt.name,
            passengerCapacity: vt.passengerCapacity,
            twoWheelerCapacity: vt.twoWheelerCapacity,
            dwellBufferMins: vt.dwellBufferMins,
            baseCostPerKmPaise: vt.baseCostPerKmPaise,
          },
        });
      }

      for (const v of state.vehicles) {
        await tx.vehicle.upsert({
          where: { id: v.id },
          create: {
            id: v.id,
            vehicleTypeId: v.vehicleTypeId,
            regNumber: v.regNumber,
            passengerCapacity: v.passengerCapacity,
            twoWheelerCapacity: v.twoWheelerCapacity,
            insuranceExpiresOn: v.insuranceExpiresOn,
            permitExpiresOn: v.permitExpiresOn,
            status: v.status,
          },
          update: {
            vehicleTypeId: v.vehicleTypeId,
            regNumber: v.regNumber,
            passengerCapacity: v.passengerCapacity,
            twoWheelerCapacity: v.twoWheelerCapacity,
            insuranceExpiresOn: v.insuranceExpiresOn,
            permitExpiresOn: v.permitExpiresOn,
            status: v.status,
          },
        });
      }

      for (const d of state.drivers) {
        await tx.user.upsert({
          where: { id: d.userId },
          create: {
            id: d.userId,
            username: d.username,
            fullName: d.fullName,
            role: 'DRIVER',
            phone: d.phone,
          },
          update: { fullName: d.fullName, phone: d.phone },
        });
        await tx.driver.upsert({
          where: { id: d.id },
          create: {
            id: d.id,
            userId: d.userId,
            username: d.username,
            fullName: d.fullName,
            phone: d.phone,
            licenseNumber: d.licenseNumber,
            licenseExpiresOn: d.licenseExpiresOn,
            assignedVehicleId: d.assignedVehicleId,
            status: d.status,
          },
          update: {
            username: d.username,
            fullName: d.fullName,
            phone: d.phone,
            licenseNumber: d.licenseNumber,
            licenseExpiresOn: d.licenseExpiresOn,
            assignedVehicleId: d.assignedVehicleId,
            status: d.status,
          },
        });
      }

      for (const dp of state.deliveryPartners) {
        await tx.user.upsert({
          where: { id: dp.userId },
          create: {
            id: dp.userId,
            companyId: dp.companyId,
            username: dp.username,
            fullName: dp.fullName,
            role: 'DELIVERY_PARTNER',
            phone: dp.phone,
            riderCode: dp.riderCode,
          },
          update: {
            companyId: dp.companyId,
            fullName: dp.fullName,
            phone: dp.phone,
            riderCode: dp.riderCode,
          },
        });
        await tx.deliveryPartner.upsert({
          where: { id: dp.id },
          create: {
            id: dp.id,
            userId: dp.userId,
            companyId: dp.companyId,
            hubId: dp.hubId,
            preferredZoneId: dp.preferredZoneId,
            username: dp.username,
            riderCode: dp.riderCode,
            fullName: dp.fullName,
            phone: dp.phone,
            twoWheelerReg: dp.twoWheelerReg,
            isActive: dp.isActive,
          },
          update: {
            companyId: dp.companyId,
            hubId: dp.hubId,
            preferredZoneId: dp.preferredZoneId,
            fullName: dp.fullName,
            phone: dp.phone,
            twoWheelerReg: dp.twoWheelerReg,
            isActive: dp.isActive,
          },
        });
      }

      for (const dem of state.demands) {
        await tx.deliveryDemand.upsert({
          where: { id: dem.id },
          create: {
            id: dem.id,
            companyId: dem.companyId,
            hubId: dem.hubId,
            zoneId: dem.zoneId,
            shiftDate: dem.shiftDate,
            passengerCount: dem.passengerCount,
            twoWheelerCount: dem.twoWheelerCount,
            earliestPickupUtc: new Date(dem.earliestPickupUtc),
            preferredPickupUtc: new Date(dem.preferredPickupUtc),
            latestPickupUtc: new Date(dem.latestPickupUtc),
            returnEarliestUtc: dem.returnEarliestUtc ? new Date(dem.returnEarliestUtc) : null,
            returnLatestUtc: dem.returnLatestUtc ? new Date(dem.returnLatestUtc) : null,
            afterCutoff: dem.afterCutoff,
            status: dem.status,
            notes: dem.notes,
            createdAt: new Date(dem.createdAt),
            updatedAt: new Date(dem.updatedAt),
          },
          update: {
            status: dem.status,
            afterCutoff: dem.afterCutoff,
            notes: dem.notes,
            updatedAt: new Date(dem.updatedAt),
          },
        });
      }

      for (const t of state.trips) {
        await tx.trip.upsert({
          where: { id: t.id },
          create: {
            id: t.id,
            tripCode: t.tripCode,
            zoneId: t.zoneId,
            vehicleTypeId: t.vehicleTypeId,
            vehicleId: t.vehicleId,
            driverId: t.driverId,
            shiftDate: t.shiftDate,
            status: t.status,
            totalPassengers: t.totalPassengers,
            totalTwoWheelers: t.totalTwoWheelers,
            plannedDistanceKm: t.plannedDistanceKm,
            detourPercent: t.detourPercent,
            estimatedTotalCostPaise: t.estimatedTotalCostPaise,
            outboundStartUtc: new Date(t.outboundStartUtc),
            outboundEndUtc: new Date(t.outboundEndUtc),
            returnPooled: t.returnPooled,
            returnEmptyCostPaise: t.returnEmptyCostPaise,
            returnStartUtc: t.returnStartUtc ? new Date(t.returnStartUtc) : null,
            returnEndUtc: t.returnEndUtc ? new Date(t.returnEndUtc) : null,
            pickupSequence: asJson(t.pickupSequence),
            matchingChecks: asJson(t.matchingChecks),
            confirmationDeadlineUtc: t.confirmationDeadlineUtc
              ? new Date(t.confirmationDeadlineUtc)
              : null,
            adminApproved: t.adminApproved,
            createdAt: new Date(t.createdAt),
            updatedAt: new Date(t.updatedAt),
          },
          update: {
            vehicleId: t.vehicleId,
            driverId: t.driverId,
            status: t.status,
            totalPassengers: t.totalPassengers,
            totalTwoWheelers: t.totalTwoWheelers,
            plannedDistanceKm: t.plannedDistanceKm,
            detourPercent: t.detourPercent,
            estimatedTotalCostPaise: t.estimatedTotalCostPaise,
            pickupSequence: asJson(t.pickupSequence),
            matchingChecks: asJson(t.matchingChecks),
            confirmationDeadlineUtc: t.confirmationDeadlineUtc
              ? new Date(t.confirmationDeadlineUtc)
              : null,
            adminApproved: t.adminApproved,
            updatedAt: new Date(t.updatedAt),
          },
        });
      }

      for (const a of state.allocations) {
        await tx.tripAllocation.upsert({
          where: { id: a.id },
          create: {
            id: a.id,
            tripId: a.tripId,
            companyId: a.companyId,
            demandId: a.demandId,
            allocatedPassengers: a.allocatedPassengers,
            allocatedTwoWheelers: a.allocatedTwoWheelers,
            passengerKm: a.passengerKm,
            allocatedCostPaise: a.allocatedCostPaise,
            allocationFormula: asJson(a.allocationFormula),
            confirmStatus: a.confirmStatus,
            confirmedAt: a.confirmedAt ? new Date(a.confirmedAt) : null,
            rejectionReason: a.rejectionReason,
          },
          update: {
            allocatedPassengers: a.allocatedPassengers,
            allocatedTwoWheelers: a.allocatedTwoWheelers,
            passengerKm: a.passengerKm,
            allocatedCostPaise: a.allocatedCostPaise,
            allocationFormula: asJson(a.allocationFormula),
            confirmStatus: a.confirmStatus,
            confirmedAt: a.confirmedAt ? new Date(a.confirmedAt) : null,
            rejectionReason: a.rejectionReason,
          },
        });
      }

      for (const p of state.passengers) {
        await tx.tripPassenger.upsert({
          where: { id: p.id },
          create: {
            id: p.id,
            allocationId: p.allocationId,
            tripId: p.tripId,
            companyId: p.companyId,
            userId: p.userId,
            riderCode: p.riderCode,
            firstName: p.firstName,
            maskedPhone: p.maskedPhone,
            boardingPin: p.boardingPin,
            boardedAt: p.boardedAt ? new Date(p.boardedAt) : null,
            createdAt: new Date(p.createdAt),
          },
          update: {
            boardedAt: p.boardedAt ? new Date(p.boardedAt) : null,
          },
        });
      }

      for (const ev of state.tripEvents) {
        await tx.tripEvent.upsert({
          where: { id: ev.id },
          create: {
            id: ev.id,
            tripId: ev.tripId,
            actorUsername: ev.actorUsername,
            fromStatus: ev.fromStatus,
            toStatus: ev.toStatus,
            note: ev.note,
            occurredAt: new Date(ev.occurredAt),
          },
          update: { note: ev.note },
        });
      }

      for (const rc of state.rateCards) {
        await tx.rateCard.upsert({
          where: { id: rc.id },
          create: {
            id: rc.id,
            companyId: rc.companyId,
            version: rc.version,
            billingModel: rc.billingModel,
            ratePaise: rc.ratePaise,
            minChargePaise: rc.minChargePaise,
            effectiveFrom: new Date(rc.effectiveFrom),
            effectiveTo: rc.effectiveTo ? new Date(rc.effectiveTo) : null,
          },
          update: { ratePaise: rc.ratePaise, minChargePaise: rc.minChargePaise },
        });
      }

      for (const b of state.baselineCosts) {
        await tx.baselineCost.upsert({
          where: { id: b.id },
          create: {
            id: b.id,
            companyId: b.companyId,
            zoneId: b.zoneId,
            periodLabel: b.periodLabel,
            costPerPassengerPaise: b.costPerPassengerPaise,
            costPerTripPaise: b.costPerTripPaise,
            source: b.source,
            supportingDocRef: b.supportingDocRef,
            enteredByUsername: b.enteredByUsername,
            verifiedByAdmin: b.verifiedByAdmin,
            verifiedAt: b.verifiedAt ? new Date(b.verifiedAt) : null,
            createdAt: new Date(b.createdAt),
          },
          update: {
            verifiedByAdmin: b.verifiedByAdmin,
            verifiedAt: b.verifiedAt ? new Date(b.verifiedAt) : null,
          },
        });
      }

      for (const inv of state.invoices) {
        await tx.invoice.upsert({
          where: { id: inv.id },
          create: {
            id: inv.id,
            companyId: inv.companyId,
            invoiceNumber: inv.invoiceNumber,
            gstin: inv.gstin,
            sacCode: inv.sacCode,
            subtotalPaise: inv.subtotalPaise,
            cgstPaise: inv.cgstPaise,
            sgstPaise: inv.sgstPaise,
            totalPaise: inv.totalPaise,
            status: inv.status,
            issuedAt: new Date(inv.issuedAt),
            dueAt: new Date(inv.dueAt),
          },
          update: {
            status: inv.status,
            subtotalPaise: inv.subtotalPaise,
            cgstPaise: inv.cgstPaise,
            sgstPaise: inv.sgstPaise,
            totalPaise: inv.totalPaise,
          },
        });
        for (const ln of inv.lines) {
          await tx.invoiceLine.upsert({
            where: { id: ln.id },
            create: {
              id: ln.id,
              invoiceId: inv.id,
              allocationId: ln.allocationId ?? null,
              tripId: ln.tripId,
              tripCode: ln.tripCode,
              description: ln.description,
              quantity: ln.quantity,
              unitPricePaise: ln.unitPricePaise,
              lineTotalPaise: ln.lineTotalPaise,
            },
            update: { lineTotalPaise: ln.lineTotalPaise },
          });
        }
      }

      for (const pay of state.payments) {
        await tx.payment.upsert({
          where: { id: pay.id },
          create: {
            id: pay.id,
            invoiceId: pay.invoiceId,
            companyId: pay.companyId,
            amountPaise: pay.amountPaise,
            reference: pay.reference,
            paidAt: new Date(pay.paidAt),
            recordedByUsername: pay.recordedByUsername,
          },
          update: { amountPaise: pay.amountPaise, reference: pay.reference },
        });
      }

      for (const log of state.auditLogs) {
        await tx.auditLog.upsert({
          where: { id: log.id },
          create: {
            id: log.id,
            companyId: log.companyId,
            actorUsername: log.actorUsername,
            action: log.action,
            entityType: log.entityType,
            entityId: log.entityId,
            reason: log.reason,
            createdAt: new Date(log.createdAt),
          },
          update: {},
        });
      }

      for (const ev of state.outboxEvents) {
        await tx.outboxEvent.upsert({
          where: { id: ev.id },
          create: {
            id: ev.id,
            eventType: ev.eventType,
            companyId: ev.companyId,
            aggregateType: 'Trip',
            aggregateId: ev.aggregateId,
            payload: asJson(ev.payload),
            status: ev.status,
            retryCount: ev.retryCount,
            lastError: ev.lastError,
            createdAt: new Date(ev.createdAt),
          },
          update: { status: ev.status, retryCount: ev.retryCount, lastError: ev.lastError },
        });
      }

      // Prune records removed on demo reset
      await tx.outboxEvent.deleteMany({
        where: { id: { notIn: state.outboxEvents.map((e) => e.id) } },
      });
      await tx.auditLog.deleteMany({ where: { id: { notIn: state.auditLogs.map((l) => l.id) } } });
      await tx.payment.deleteMany({ where: { id: { notIn: state.payments.map((p) => p.id) } } });
      await tx.invoiceLine.deleteMany({
        where: { id: { notIn: state.invoices.flatMap((i) => i.lines.map((l) => l.id)) } },
      });
      await tx.invoice.deleteMany({ where: { id: { notIn: state.invoices.map((i) => i.id) } } });
      await tx.baselineCost.deleteMany({
        where: { id: { notIn: state.baselineCosts.map((b) => b.id) } },
      });
      await tx.rateCard.deleteMany({ where: { id: { notIn: state.rateCards.map((r) => r.id) } } });
      await tx.tripEvent.deleteMany({
        where: { id: { notIn: state.tripEvents.map((e) => e.id) } },
      });
      await tx.tripPassenger.deleteMany({
        where: { id: { notIn: state.passengers.map((p) => p.id) } },
      });
      await tx.tripAllocation.deleteMany({
        where: { id: { notIn: state.allocations.map((a) => a.id) } },
      });
      await tx.trip.deleteMany({ where: { id: { notIn: state.trips.map((t) => t.id) } } });
      await tx.deliveryDemand.deleteMany({
        where: { id: { notIn: state.demands.map((d) => d.id) } },
      });
      await tx.deliveryPartner.deleteMany({
        where: { id: { notIn: state.deliveryPartners.map((p) => p.id) } },
      });
      await tx.driver.deleteMany({ where: { id: { notIn: state.drivers.map((d) => d.id) } } });
      await tx.vehicle.deleteMany({ where: { id: { notIn: state.vehicles.map((v) => v.id) } } });
      await tx.vehicleType.deleteMany({
        where: { id: { notIn: state.vehicleTypes.map((vt) => vt.id) } },
      });
      await tx.hub.deleteMany({ where: { id: { notIn: state.hubs.map((h) => h.id) } } });
      await tx.company.deleteMany({ where: { id: { notIn: state.companies.map((c) => c.id) } } });
      await tx.deliveryZone.deleteMany({ where: { id: { notIn: state.zones.map((z) => z.id) } } });
    },
    { timeout: 20000 },
  );
}

export async function loadStateFromPostgres(prisma: PrismaClient): Promise<RoutePoolState> {
  const companyCount = await prisma.company.count();
  if (companyCount === 0) {
    const seed = createSeedState();
    await syncStateToPostgres(prisma, seed);
    return seed;
  }

  const [
    settingsRows,
    zones,
    companies,
    hubs,
    vehicleTypes,
    vehicles,
    drivers,
    deliveryPartners,
    demands,
    trips,
    allocations,
    passengers,
    tripEvents,
    rateCards,
    baselineCosts,
    invoices,
    payments,
    auditLogs,
    outboxEvents,
  ] = await Promise.all([
    prisma.setting.findMany(),
    prisma.deliveryZone.findMany({ orderBy: { code: 'asc' } }),
    prisma.company.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.hub.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.vehicleType.findMany({ orderBy: { code: 'asc' } }),
    prisma.vehicle.findMany({ orderBy: { regNumber: 'asc' } }),
    prisma.driver.findMany({ orderBy: { username: 'asc' } }),
    prisma.deliveryPartner.findMany({ orderBy: { username: 'asc' } }),
    prisma.deliveryDemand.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.trip.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.tripAllocation.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.tripPassenger.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.tripEvent.findMany({ orderBy: { occurredAt: 'desc' } }),
    prisma.rateCard.findMany({ orderBy: { version: 'asc' } }),
    prisma.baselineCost.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.invoice.findMany({ include: { lines: true }, orderBy: { createdAt: 'desc' } }),
    prisma.payment.findMany({ orderBy: { paidAt: 'desc' } }),
    prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }),
    prisma.outboxEvent.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }),
  ]);

  const defaultSettings = createSeedState().settings;

  return {
    settings: parseSettings(settingsRows, defaultSettings),
    zones: zones.map((z) => ({
      id: z.id,
      code: z.code,
      name: z.name,
      city: z.city,
      centroidLat: z.centroidLat,
      centroidLng: z.centroidLng,
      radiusKm: z.radiusKm,
      adjacentZoneCodes: z.adjacentZoneCodes,
      standardDwellMins: z.standardDwellMins,
      isActive: z.isActive,
    })),
    companies: companies.map((c) => ({
      id: c.id,
      code: c.code,
      legalName: c.legalName,
      tradeName: c.tradeName,
      gstin: c.gstin,
      contactEmail: c.contactEmail,
      contactPhone: c.contactPhone,
      billingModel: c.billingModel,
      status: c.status,
      statusReason: c.statusReason,
      createdAt: c.createdAt.toISOString(),
    })),
    hubs: hubs.map((h) => ({
      id: h.id,
      companyId: h.companyId,
      name: h.name,
      address: h.address,
      lat: h.lat,
      lng: h.lng,
      supervisorName: h.supervisorName,
      supervisorPhone: h.supervisorPhone,
      isActive: h.isActive,
    })),
    vehicleTypes: vehicleTypes.map((vt) => ({
      id: vt.id,
      code: vt.code,
      name: vt.name,
      passengerCapacity: vt.passengerCapacity,
      twoWheelerCapacity: vt.twoWheelerCapacity,
      dwellBufferMins: vt.dwellBufferMins,
      baseCostPerKmPaise: vt.baseCostPerKmPaise,
    })),
    vehicles: vehicles.map((v) => ({
      id: v.id,
      vehicleTypeId: v.vehicleTypeId,
      regNumber: v.regNumber,
      passengerCapacity: v.passengerCapacity,
      twoWheelerCapacity: v.twoWheelerCapacity,
      insuranceExpiresOn: v.insuranceExpiresOn,
      permitExpiresOn: v.permitExpiresOn,
      status: v.status,
    })),
    drivers: drivers.map((d) => ({
      id: d.id,
      userId: d.userId,
      username: d.username,
      fullName: d.fullName,
      phone: d.phone,
      licenseNumber: d.licenseNumber,
      licenseExpiresOn: d.licenseExpiresOn,
      assignedVehicleId: d.assignedVehicleId,
      status: d.status,
    })),
    deliveryPartners: deliveryPartners.map((dp) => ({
      id: dp.id,
      userId: dp.userId,
      companyId: dp.companyId,
      hubId: dp.hubId,
      preferredZoneId: dp.preferredZoneId,
      username: dp.username,
      riderCode: dp.riderCode,
      fullName: dp.fullName,
      phone: dp.phone,
      twoWheelerReg: dp.twoWheelerReg,
      isActive: dp.isActive,
    })),
    demands: demands.map((d) => ({
      id: d.id,
      companyId: d.companyId,
      hubId: d.hubId,
      zoneId: d.zoneId,
      shiftDate: d.shiftDate,
      passengerCount: d.passengerCount,
      twoWheelerCount: d.twoWheelerCount,
      earliestPickupUtc: d.earliestPickupUtc.toISOString(),
      preferredPickupUtc: d.preferredPickupUtc.toISOString(),
      latestPickupUtc: d.latestPickupUtc.toISOString(),
      returnEarliestUtc: d.returnEarliestUtc ? d.returnEarliestUtc.toISOString() : null,
      returnLatestUtc: d.returnLatestUtc ? d.returnLatestUtc.toISOString() : null,
      afterCutoff: d.afterCutoff,
      status: d.status,
      notes: d.notes,
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
    })),
    trips: trips.map((t) => ({
      id: t.id,
      tripCode: t.tripCode,
      zoneId: t.zoneId,
      vehicleTypeId: t.vehicleTypeId,
      vehicleId: t.vehicleId,
      driverId: t.driverId,
      shiftDate: t.shiftDate,
      status: t.status,
      totalPassengers: t.totalPassengers,
      totalTwoWheelers: t.totalTwoWheelers,
      plannedDistanceKm: t.plannedDistanceKm,
      detourPercent: t.detourPercent,
      estimatedTotalCostPaise: t.estimatedTotalCostPaise,
      outboundStartUtc: t.outboundStartUtc.toISOString(),
      outboundEndUtc: t.outboundEndUtc.toISOString(),
      returnPooled: t.returnPooled,
      returnEmptyCostPaise: t.returnEmptyCostPaise,
      returnStartUtc: t.returnStartUtc ? t.returnStartUtc.toISOString() : null,
      returnEndUtc: t.returnEndUtc ? t.returnEndUtc.toISOString() : null,
      pickupSequence: (Array.isArray(t.pickupSequence)
        ? t.pickupSequence
        : []) as unknown as PickupStop[],
      matchingChecks: (Array.isArray(t.matchingChecks)
        ? t.matchingChecks
        : []) as unknown as MatchingCheckResult[],
      confirmationDeadlineUtc: t.confirmationDeadlineUtc
        ? t.confirmationDeadlineUtc.toISOString()
        : null,
      adminApproved: t.adminApproved,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    })),
    allocations: allocations.map((a) => ({
      id: a.id,
      tripId: a.tripId,
      companyId: a.companyId,
      demandId: a.demandId,
      allocatedPassengers: a.allocatedPassengers,
      allocatedTwoWheelers: a.allocatedTwoWheelers,
      passengerKm: a.passengerKm,
      allocatedCostPaise: a.allocatedCostPaise,
      allocationFormula: a.allocationFormula as unknown as TripAllocation['allocationFormula'],
      confirmStatus: a.confirmStatus,
      confirmedAt: a.confirmedAt ? a.confirmedAt.toISOString() : null,
      rejectionReason: a.rejectionReason,
    })),
    passengers: passengers.map((p) => ({
      id: p.id,
      allocationId: p.allocationId,
      tripId: p.tripId,
      companyId: p.companyId,
      userId: p.userId,
      riderCode: p.riderCode,
      firstName: p.firstName,
      maskedPhone: p.maskedPhone,
      boardingPin: p.boardingPin ?? '',
      boardedAt: p.boardedAt ? p.boardedAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    })),
    tripEvents: tripEvents.map((ev) => ({
      id: ev.id,
      tripId: ev.tripId,
      actorUsername: ev.actorUsername,
      fromStatus: ev.fromStatus,
      toStatus: ev.toStatus,
      note: ev.note ?? '',
      occurredAt: ev.occurredAt.toISOString(),
    })),
    rateCards: rateCards.map((rc) => ({
      id: rc.id,
      companyId: rc.companyId,
      version: rc.version,
      billingModel: rc.billingModel,
      ratePaise: rc.ratePaise,
      minChargePaise: rc.minChargePaise,
      effectiveFrom: rc.effectiveFrom.toISOString(),
      effectiveTo: rc.effectiveTo ? rc.effectiveTo.toISOString() : null,
    })),
    baselineCosts: baselineCosts.map((b) => ({
      id: b.id,
      companyId: b.companyId,
      zoneId: b.zoneId,
      periodLabel: b.periodLabel,
      costPerPassengerPaise: b.costPerPassengerPaise,
      costPerTripPaise: b.costPerTripPaise,
      source: b.source,
      supportingDocRef: b.supportingDocRef,
      enteredByUsername: b.enteredByUsername,
      verifiedByAdmin: b.verifiedByAdmin,
      verifiedAt: b.verifiedAt ? b.verifiedAt.toISOString() : null,
      createdAt: b.createdAt.toISOString(),
    })),
    invoices: invoices.map((inv) => ({
      id: inv.id,
      companyId: inv.companyId,
      invoiceNumber: inv.invoiceNumber,
      gstin: inv.gstin,
      sacCode: inv.sacCode,
      subtotalPaise: inv.subtotalPaise,
      cgstPaise: inv.cgstPaise,
      sgstPaise: inv.sgstPaise,
      totalPaise: inv.totalPaise,
      status: inv.status,
      issuedAt: (inv.issuedAt ?? inv.createdAt).toISOString(),
      dueAt: (inv.dueAt ?? inv.createdAt).toISOString(),
      lines: inv.lines.map((ln) => ({
        id: ln.id,
        allocationId: ln.allocationId ?? undefined,
        tripId: ln.tripId ?? '',
        tripCode: ln.tripCode,
        description: ln.description,
        quantity: ln.quantity,
        unitPricePaise: ln.unitPricePaise,
        lineTotalPaise: ln.lineTotalPaise,
      })),
    })),
    payments: payments.map((pay) => ({
      id: pay.id,
      invoiceId: pay.invoiceId,
      companyId: pay.companyId,
      amountPaise: pay.amountPaise,
      reference: pay.reference,
      paidAt: pay.paidAt.toISOString(),
      recordedByUsername: pay.recordedByUsername,
    })),
    auditLogs: auditLogs.map((log) => ({
      id: log.id,
      companyId: log.companyId,
      actorUsername: log.actorUsername,
      action: log.action,
      entityType: log.entityType,
      entityId: log.entityId ?? '',
      reason: log.reason,
      createdAt: log.createdAt.toISOString(),
    })),
    outboxEvents: outboxEvents.map((ev) => ({
      id: ev.id,
      eventType: ev.eventType,
      companyId: ev.companyId,
      aggregateId: ev.aggregateId,
      payload: (ev.payload && typeof ev.payload === 'object' ? ev.payload : {}) as Record<
        string,
        unknown
      >,
      status: ev.status,
      retryCount: ev.retryCount,
      lastError: ev.lastError,
      createdAt: ev.createdAt.toISOString(),
    })),
  };
}

export async function hydrateStoreFromDb(): Promise<void> {
  if (!isDatabasePersistenceEnabled()) return;
  const prisma = getPrismaClient();
  if (!prisma) return;
  try {
    const state = await loadStateFromPostgres(prisma);
    writeState(state);
  } catch (err) {
    globalForDbSync.__routePoolDbRetryAt = Date.now() + 10_000;
    console.warn('[RoutePool DB] Falling back to local/tmp state store:', (err as Error).message);
  }
}

export async function flushStoreToDb(): Promise<void> {
  if (!isDatabasePersistenceEnabled()) return;
  const prisma = getPrismaClient();
  if (!prisma) return;
  try {
    await syncStateToPostgres(prisma, readState());
  } catch (err) {
    console.warn('[RoutePool DB] Failed to flush state to Postgres:', (err as Error).message);
  }
}

export async function withDbMutation<T>(fn: () => T): Promise<T> {
  await hydrateStoreFromDb();
  const result = fn();
  await flushStoreToDb();
  return result;
}

export async function pingDatabase(): Promise<boolean> {
  const prisma = getPrismaClient();
  if (!prisma) return false;
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => setTimeout(() => reject(new Error('DB ping timeout')), 1500)),
    ]);
    return true;
  } catch {
    return false;
  }
}
