export type UserRole =
  'SUPER_ADMIN' | 'COMPANY_ADMIN' | 'COMPANY_OPERATOR' | 'DRIVER' | 'DELIVERY_PARTNER';

export type CompanyStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

export type BillingModel = 'PER_PASSENGER' | 'PER_TRIP' | 'MONTHLY_CONTRACT' | 'CUSTOM_OVERRIDE';

export type DemandStatus =
  'PENDING' | 'UNDER_REVIEW' | 'MATCHED' | 'PROPOSED' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';

export type TripStatus =
  | 'PROPOSED'
  | 'AWAITING_COMPANY_CONFIRMATION'
  | 'CONFIRMED'
  | 'VEHICLE_ASSIGNED'
  | 'DRIVER_ASSIGNED'
  | 'IN_PROGRESS'
  | 'RETURN_JOURNEY'
  | 'COMPLETED'
  | 'CANCELLED';

export type AllocationConfirmStatus =
  'PENDING' | 'CONFIRMED' | 'REJECTED' | 'CHANGE_REQUESTED' | 'EXPIRED';

export type VehicleStatus = 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE';

export type DriverStatus = 'AVAILABLE' | 'ON_TRIP' | 'OFF_DUTY' | 'INACTIVE';

export type InvoiceStatus = 'DRAFT' | 'ISSUED' | 'PAID' | 'OVERDUE' | 'VOID';

export type BaselineSource = 'INVOICE' | 'CONTRACT' | 'DECLARATION';

export type OutboxStatus = 'PENDING' | 'PROCESSING' | 'SENT' | 'DEAD_LETTER';

export interface MatchingSettings {
  minPickupOverlapMins: number;
  maxHubDistanceKm: number;
  maxDetourPercent: number;
  maxDetourMins: number;
  cutoffIstHhmm: string;
  confirmationWindowMins: number;
  minCompanyChargePaise: number;
}

export interface DeliveryZone {
  id: string;
  code: string;
  name: string;
  city: string;
  centroidLat: number;
  centroidLng: number;
  radiusKm: number;
  adjacentZoneCodes: string[];
  standardDwellMins: number;
  isActive: boolean;
}

export interface Company {
  id: string;
  code: string;
  legalName: string;
  tradeName: string;
  gstin: string | null;
  contactEmail: string;
  contactPhone: string;
  billingModel: BillingModel;
  status: CompanyStatus;
  statusReason: string | null;
  createdAt: string;
}

export interface Hub {
  id: string;
  companyId: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  supervisorName: string | null;
  supervisorPhone: string | null;
  isActive: boolean;
}

export interface VehicleType {
  id: string;
  code: string;
  name: string;
  passengerCapacity: number;
  twoWheelerCapacity: number;
  dwellBufferMins: number;
  baseCostPerKmPaise: number;
}

export interface Vehicle {
  id: string;
  vehicleTypeId: string;
  regNumber: string;
  passengerCapacity: number;
  twoWheelerCapacity: number;
  insuranceExpiresOn: string;
  permitExpiresOn: string;
  status: VehicleStatus;
}

export interface Driver {
  id: string;
  userId: string;
  username: string;
  fullName: string;
  phone: string;
  licenseNumber: string;
  licenseExpiresOn: string;
  assignedVehicleId: string | null;
  status: DriverStatus;
}

export interface DeliveryPartner {
  id: string;
  userId: string;
  companyId: string;
  hubId: string | null;
  preferredZoneId: string | null;
  username: string;
  riderCode: string;
  fullName: string;
  phone: string;
  twoWheelerReg: string | null;
  isActive: boolean;
}

export interface DeliveryDemand {
  id: string;
  companyId: string;
  hubId: string;
  zoneId: string;
  shiftDate: string; // YYYY-MM-DD in IST
  passengerCount: number;
  twoWheelerCount: number;
  earliestPickupUtc: string;
  preferredPickupUtc: string;
  latestPickupUtc: string;
  returnEarliestUtc: string | null;
  returnLatestUtc: string | null;
  afterCutoff: boolean;
  status: DemandStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PickupStop {
  order: number;
  hubId: string;
  hubName: string;
  companyId: string;
  companyName: string;
  passengers: number;
  scheduledTimeUtc: string;
  lat: number;
  lng: number;
  completed?: boolean;
}

export interface MatchingCheckResult {
  name: string;
  passed: boolean;
  detail: string;
}

export interface Trip {
  id: string;
  tripCode: string;
  zoneId: string;
  vehicleTypeId: string;
  vehicleId: string | null;
  driverId: string | null;
  shiftDate: string;
  status: TripStatus;
  totalPassengers: number;
  totalTwoWheelers: number;
  plannedDistanceKm: number;
  detourPercent: number;
  estimatedTotalCostPaise: number;
  outboundStartUtc: string;
  outboundEndUtc: string;
  returnPooled: boolean;
  returnEmptyCostPaise: number;
  returnStartUtc: string | null;
  returnEndUtc: string | null;
  pickupSequence: PickupStop[];
  matchingChecks: MatchingCheckResult[];
  confirmationDeadlineUtc: string | null;
  adminApproved: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TripAllocation {
  id: string;
  tripId: string;
  companyId: string;
  demandId: string;
  allocatedPassengers: number;
  allocatedTwoWheelers: number;
  passengerKm: number;
  allocatedCostPaise: number;
  allocationFormula: {
    model: BillingModel;
    shareRatio: number;
    totalTripCostPaise: number;
    minChargeApplied: boolean;
  };
  confirmStatus: AllocationConfirmStatus;
  confirmedAt: string | null;
  rejectionReason: string | null;
}

export interface TripPassenger {
  id: string;
  allocationId: string;
  tripId: string;
  companyId: string;
  userId: string | null;
  riderCode: string;
  firstName: string;
  maskedPhone: string;
  boardingPin: string;
  boardedAt: string | null;
  createdAt: string;
}

export interface TripEvent {
  id: string;
  tripId: string;
  actorUsername: string;
  fromStatus: TripStatus | null;
  toStatus: TripStatus;
  note: string;
  occurredAt: string;
}

export interface RateCard {
  id: string;
  companyId: string | null;
  version: number;
  billingModel: BillingModel;
  ratePaise: number;
  minChargePaise: number;
  effectiveFrom: string;
  effectiveTo: string | null;
}

export interface BaselineCost {
  id: string;
  companyId: string;
  zoneId: string | null;
  periodLabel: string;
  costPerPassengerPaise: number | null;
  costPerTripPaise: number | null;
  source: BaselineSource;
  supportingDocRef: string | null;
  enteredByUsername: string;
  verifiedByAdmin: boolean;
  verifiedAt: string | null;
  createdAt: string;
}

export interface InvoiceLine {
  id: string;
  allocationId?: string;
  tripId: string;
  tripCode: string;
  description: string;
  quantity: number;
  unitPricePaise: number;
  lineTotalPaise: number;
}

export interface Invoice {
  id: string;
  companyId: string;
  invoiceNumber: string;
  gstin: string | null;
  sacCode: string;
  subtotalPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  totalPaise: number;
  status: InvoiceStatus;
  issuedAt: string;
  dueAt: string;
  lines: InvoiceLine[];
}

export interface Payment {
  id: string;
  invoiceId: string;
  companyId: string;
  amountPaise: number;
  reference: string;
  paidAt: string;
  recordedByUsername: string;
}

export interface AuditLog {
  id: string;
  companyId: string | null;
  actorUsername: string;
  action: string;
  entityType: string;
  entityId: string;
  reason: string | null;
  createdAt: string;
}

export interface OutboxEvent {
  id: string;
  eventType: string;
  companyId: string | null;
  aggregateId: string;
  payload: Record<string, unknown>;
  status: OutboxStatus;
  retryCount: number;
  lastError: string | null;
  createdAt: string;
}

export interface RoutePoolState {
  settings: MatchingSettings;
  zones: DeliveryZone[];
  companies: Company[];
  hubs: Hub[];
  vehicleTypes: VehicleType[];
  vehicles: Vehicle[];
  drivers: Driver[];
  deliveryPartners: DeliveryPartner[];
  demands: DeliveryDemand[];
  trips: Trip[];
  allocations: TripAllocation[];
  passengers: TripPassenger[];
  tripEvents: TripEvent[];
  rateCards: RateCard[];
  baselineCosts: BaselineCost[];
  invoices: Invoice[];
  payments: Payment[];
  auditLogs: AuditLog[];
  outboxEvents: OutboxEvent[];
}
