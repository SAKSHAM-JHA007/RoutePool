-- RoutePool v2.0 PostgreSQL 16 + PostGIS Schema
-- All timestamps stored in UTC (TIMESTAMPTZ); display formatted in Asia/Kolkata (IST).
-- All monetary amounts stored as INTEGER paise (INR * 100).

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS postgis;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

CREATE TYPE user_role AS ENUM (
  'SUPER_ADMIN',
  'COMPANY_ADMIN',
  'COMPANY_OPERATOR',
  'DRIVER',
  'DELIVERY_PARTNER'
);

CREATE TYPE company_status AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED');

CREATE TYPE billing_model AS ENUM ('PER_PASSENGER', 'PER_TRIP', 'MONTHLY_CONTRACT', 'CUSTOM_OVERRIDE');

CREATE TYPE demand_status AS ENUM (
  'PENDING',
  'UNDER_REVIEW',
  'MATCHED',
  'PROPOSED',
  'CONFIRMED',
  'CANCELLED',
  'EXPIRED'
);

CREATE TYPE trip_status AS ENUM (
  'PROPOSED',
  'AWAITING_COMPANY_CONFIRMATION',
  'CONFIRMED',
  'VEHICLE_ASSIGNED',
  'DRIVER_ASSIGNED',
  'IN_PROGRESS',
  'RETURN_JOURNEY',
  'COMPLETED',
  'CANCELLED'
);

CREATE TYPE trip_leg_type AS ENUM ('OUTBOUND', 'RETURN');

CREATE TYPE allocation_confirm_status AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED', 'CHANGE_REQUESTED', 'EXPIRED');

CREATE TYPE vehicle_status AS ENUM ('ACTIVE', 'MAINTENANCE', 'INACTIVE');

CREATE TYPE driver_status AS ENUM ('AVAILABLE', 'ON_TRIP', 'OFF_DUTY', 'INACTIVE');

CREATE TYPE invoice_status AS ENUM ('DRAFT', 'ISSUED', 'PAID', 'OVERDUE', 'VOID');

CREATE TYPE baseline_source AS ENUM ('INVOICE', 'CONTRACT', 'DECLARATION');

CREATE TYPE outbox_status AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'DEAD_LETTER');

-- ---------------------------------------------------------------------------
-- Core Settings & Geography
-- ---------------------------------------------------------------------------

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  description TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE delivery_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  city VARCHAR(60) NOT NULL DEFAULT 'Bengaluru',
  centroid_lat DOUBLE PRECISION NOT NULL,
  centroid_lng DOUBLE PRECISION NOT NULL,
  radius_km NUMERIC(6, 2) NOT NULL DEFAULT 3.00,
  boundary GEOMETRY(Polygon, 4326),
  centroid GEOGRAPHY(Point, 4326) GENERATED ALWAYS AS (
    ST_SetSRID(ST_MakePoint(centroid_lng, centroid_lat), 4326)::geography
  ) STORED,
  adjacent_zone_codes TEXT[] NOT NULL DEFAULT '{}',
  standard_dwell_mins INT NOT NULL DEFAULT 10,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_delivery_zones_boundary ON delivery_zones USING GIST (boundary);
CREATE INDEX idx_delivery_zones_centroid ON delivery_zones USING GIST (centroid);

-- ---------------------------------------------------------------------------
-- Tenants & Users
-- ---------------------------------------------------------------------------

CREATE TABLE companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(32) NOT NULL UNIQUE,
  legal_name VARCHAR(160) NOT NULL,
  trade_name VARCHAR(160) NOT NULL,
  gstin VARCHAR(20),
  contact_email VARCHAR(160) NOT NULL,
  contact_phone VARCHAR(24) NOT NULL,
  billing_model billing_model NOT NULL DEFAULT 'PER_PASSENGER',
  status company_status NOT NULL DEFAULT 'PENDING',
  status_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
  username VARCHAR(64) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  role user_role NOT NULL,
  email VARCHAR(160),
  phone VARCHAR(24),
  rider_code VARCHAR(32),
  password_hash TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_user_company_scope CHECK (
    (role IN ('SUPER_ADMIN', 'DRIVER') AND company_id IS NULL) OR
    (role IN ('COMPANY_ADMIN', 'COMPANY_OPERATOR', 'DELIVERY_PARTNER') AND company_id IS NOT NULL)
  )
);

CREATE INDEX idx_users_company_id ON users (company_id);

CREATE TABLE hubs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  address TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  location GEOGRAPHY(Point, 4326) GENERATED ALWAYS AS (
    ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
  ) STORED,
  supervisor_name VARCHAR(120),
  supervisor_phone VARCHAR(24),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_hubs_company_id ON hubs (company_id);
CREATE INDEX idx_hubs_location ON hubs USING GIST (location);

-- ---------------------------------------------------------------------------
-- Fleet & Drivers
-- ---------------------------------------------------------------------------

CREATE TABLE vehicle_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  passenger_capacity INT NOT NULL CHECK (passenger_capacity > 0),
  two_wheeler_capacity INT NOT NULL DEFAULT 0 CHECK (two_wheeler_capacity >= 0),
  dwell_buffer_mins INT NOT NULL DEFAULT 5,
  base_cost_per_km_paise INT NOT NULL CHECK (base_cost_per_km_paise >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_type_id UUID NOT NULL REFERENCES vehicle_types(id),
  reg_number VARCHAR(32) NOT NULL UNIQUE,
  passenger_capacity INT NOT NULL CHECK (passenger_capacity > 0),
  two_wheeler_capacity INT NOT NULL DEFAULT 0 CHECK (two_wheeler_capacity >= 0),
  insurance_expires_on DATE NOT NULL,
  permit_expires_on DATE NOT NULL,
  status vehicle_status NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE drivers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  license_number VARCHAR(48) NOT NULL UNIQUE,
  license_expires_on DATE NOT NULL,
  assigned_vehicle_id UUID REFERENCES vehicles(id) ON DELETE SET NULL,
  status driver_status NOT NULL DEFAULT 'AVAILABLE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE delivery_partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  hub_id UUID REFERENCES hubs(id) ON DELETE SET NULL,
  preferred_zone_id UUID REFERENCES delivery_zones(id) ON DELETE SET NULL,
  rider_code VARCHAR(32) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  phone VARCHAR(24) NOT NULL,
  two_wheeler_reg VARCHAR(32),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_delivery_partners_company_id ON delivery_partners (company_id);
CREATE INDEX idx_delivery_partners_hub_id ON delivery_partners (hub_id);

-- ---------------------------------------------------------------------------
-- Demands & Matching Proposals / Trips
-- ---------------------------------------------------------------------------

CREATE TABLE delivery_demands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  hub_id UUID NOT NULL REFERENCES hubs(id),
  zone_id UUID NOT NULL REFERENCES delivery_zones(id),
  shift_date DATE NOT NULL,
  passenger_count INT NOT NULL CHECK (passenger_count > 0),
  two_wheeler_count INT NOT NULL DEFAULT 0 CHECK (two_wheeler_count >= 0),
  earliest_pickup_utc TIMESTAMPTZ NOT NULL,
  preferred_pickup_utc TIMESTAMPTZ NOT NULL,
  latest_pickup_utc TIMESTAMPTZ NOT NULL,
  return_earliest_utc TIMESTAMPTZ,
  return_latest_utc TIMESTAMPTZ,
  after_cutoff BOOLEAN NOT NULL DEFAULT FALSE,
  status demand_status NOT NULL DEFAULT 'PENDING',
  notes TEXT,
  created_by_user_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_demand_pickup_order CHECK (
    earliest_pickup_utc <= preferred_pickup_utc AND preferred_pickup_utc <= latest_pickup_utc
  ),
  CONSTRAINT chk_demand_return_order CHECK (
    return_earliest_utc IS NULL OR return_latest_utc IS NULL OR return_earliest_utc <= return_latest_utc
  )
);

CREATE INDEX idx_demands_company_id ON delivery_demands (company_id);
CREATE INDEX idx_demands_zone_date ON delivery_demands (zone_id, shift_date, status);

CREATE TABLE trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_code VARCHAR(32) NOT NULL UNIQUE,
  zone_id UUID NOT NULL REFERENCES delivery_zones(id),
  vehicle_type_id UUID NOT NULL REFERENCES vehicle_types(id),
  vehicle_id UUID REFERENCES vehicles(id),
  driver_id UUID REFERENCES drivers(id),
  shift_date DATE NOT NULL,
  status trip_status NOT NULL DEFAULT 'PROPOSED',
  total_passengers INT NOT NULL CHECK (total_passengers > 0),
  total_two_wheelers INT NOT NULL DEFAULT 0,
  planned_distance_km NUMERIC(8, 2) NOT NULL,
  detour_percent NUMERIC(5, 2) NOT NULL,
  estimated_total_cost_paise INT NOT NULL CHECK (estimated_total_cost_paise >= 0),
  matching_checks JSONB NOT NULL DEFAULT '{}'::jsonb,
  confirmation_deadline_utc TIMESTAMPTZ,
  approved_by_user_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_trips_shift_status ON trips (shift_date, status);
CREATE INDEX idx_trips_driver_id ON trips (driver_id);

CREATE TABLE trip_legs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  leg_type trip_leg_type NOT NULL,
  is_pooled BOOLEAN NOT NULL DEFAULT TRUE,
  is_empty_return BOOLEAN NOT NULL DEFAULT FALSE,
  scheduled_start_utc TIMESTAMPTZ NOT NULL,
  scheduled_end_utc TIMESTAMPTZ NOT NULL,
  actual_start_utc TIMESTAMPTZ,
  actual_end_utc TIMESTAMPTZ,
  pickup_sequence JSONB NOT NULL DEFAULT '[]'::jsonb,
  UNIQUE (trip_id, leg_type)
);

CREATE TABLE trip_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  demand_id UUID NOT NULL REFERENCES delivery_demands(id),
  allocated_passengers INT NOT NULL CHECK (allocated_passengers > 0),
  allocated_two_wheelers INT NOT NULL DEFAULT 0,
  passenger_km NUMERIC(10, 2) NOT NULL,
  allocated_cost_paise INT NOT NULL CHECK (allocated_cost_paise >= 0),
  allocation_formula JSONB NOT NULL DEFAULT '{}'::jsonb,
  confirm_status allocation_confirm_status NOT NULL DEFAULT 'PENDING',
  confirmed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_trip_allocations_company_id ON trip_allocations (company_id);
CREATE UNIQUE INDEX idx_trip_allocations_active_demand
  ON trip_allocations (demand_id)
  WHERE confirm_status <> 'REJECTED';

CREATE TABLE trip_passengers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  allocation_id UUID NOT NULL REFERENCES trip_allocations(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id),
  rider_code VARCHAR(32) NOT NULL,
  first_name VARCHAR(80) NOT NULL,
  masked_phone VARCHAR(24) NOT NULL,
  boarding_pin CHAR(4),
  boarded_at TIMESTAMPTZ,
  masked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_trip_passengers_company_id ON trip_passengers (company_id);

CREATE TABLE trip_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES users(id),
  from_status trip_status,
  to_status trip_status NOT NULL,
  note TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_trip_events_trip_id ON trip_events (trip_id, occurred_at DESC);

-- ---------------------------------------------------------------------------
-- Rates, Baselines, Billing & Payments
-- ---------------------------------------------------------------------------

CREATE TABLE rate_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
  version INT NOT NULL DEFAULT 1,
  billing_model billing_model NOT NULL,
  rate_paise INT NOT NULL CHECK (rate_paise >= 0),
  min_charge_paise INT NOT NULL DEFAULT 0 CHECK (min_charge_paise >= 0),
  effective_from TIMESTAMPTZ NOT NULL,
  effective_to TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_rate_cards_company_id ON rate_cards (company_id, effective_from DESC);

CREATE TABLE baseline_costs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  zone_id UUID REFERENCES delivery_zones(id),
  period_label VARCHAR(40) NOT NULL,
  cost_per_passenger_paise INT CHECK (cost_per_passenger_paise >= 0),
  cost_per_trip_paise INT CHECK (cost_per_trip_paise >= 0),
  source baseline_source NOT NULL,
  supporting_doc_url TEXT,
  entered_by_user_id UUID REFERENCES users(id),
  verified_by_admin BOOLEAN NOT NULL DEFAULT FALSE,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_baseline_costs_company_id ON baseline_costs (company_id);

CREATE TABLE invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  invoice_number VARCHAR(40) NOT NULL UNIQUE,
  gstin VARCHAR(20),
  sac_code VARCHAR(16) NOT NULL DEFAULT '996412',
  subtotal_paise INT NOT NULL CHECK (subtotal_paise >= 0),
  cgst_paise INT NOT NULL DEFAULT 0,
  sgst_paise INT NOT NULL DEFAULT 0,
  igst_paise INT NOT NULL DEFAULT 0,
  total_paise INT NOT NULL CHECK (total_paise >= 0),
  status invoice_status NOT NULL DEFAULT 'DRAFT',
  issued_at TIMESTAMPTZ,
  due_at TIMESTAMPTZ,
  pdf_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_invoices_company_id ON invoices (company_id);

CREATE TABLE invoice_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  trip_id UUID REFERENCES trips(id),
  description TEXT NOT NULL,
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price_paise INT NOT NULL CHECK (unit_price_paise >= 0),
  line_total_paise INT NOT NULL CHECK (line_total_paise >= 0)
);

CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  amount_paise INT NOT NULL CHECK (amount_paise > 0),
  reference VARCHAR(120) NOT NULL,
  paid_at TIMESTAMPTZ NOT NULL,
  recorded_by_user_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_payments_company_id ON payments (company_id);

-- ---------------------------------------------------------------------------
-- Notifications, Audit Log & Transactional Outbox
-- ---------------------------------------------------------------------------

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  channel VARCHAR(24) NOT NULL DEFAULT 'EMAIL',
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notifications_company_id ON notifications (company_id);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id TEXT,
  reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_company_id ON audit_logs (company_id, created_at DESC);

CREATE TABLE outbox_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type VARCHAR(80) NOT NULL,
  event_version INT NOT NULL DEFAULT 1,
  company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
  aggregate_type VARCHAR(64) NOT NULL,
  aggregate_id TEXT NOT NULL,
  payload JSONB NOT NULL,
  status outbox_status NOT NULL DEFAULT 'PENDING',
  retry_count INT NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_outbox_pending ON outbox_events (status, next_attempt_at);

CREATE TABLE processed_events (
  event_id UUID PRIMARY KEY,
  consumer VARCHAR(64) NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
