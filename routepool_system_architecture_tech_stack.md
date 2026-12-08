# RoutePool — System Architecture & Technology Stack Specification
**Project:** RoutePool (*One Ride. Multiple Companies. Smarter Deliveries.*)  
**Team:** JARVIS 2.0 (Track 06 – MyStartupWave | CodeRed’26, BMSIT&M)  
**Target Market:** Bengaluru, India (Pilot: E-Commerce, Quick-Commerce & 3PL Hubs)  
**Version:** 2.0 (Unified MVP + Scale Architecture)

---

## 1. Architectural Vision & Core Design Principles

RoutePool is a **B2B shared transportation infrastructure layer** designed to consolidate delivery partner shift commutes across competing logistics companies without merging parcel operations or exposing proprietary rider data.

### Core Architectural Tenets
1. **Strict Multi-Tenant Data Isolation:** Company A (e.g., Flipkart) must never discover Company B's (e.g., Amazon/Meesho) hub capacity, rider identities, or unit rates. All queries enforce server-side `company_id` row-level scoping.
2. **Database as Single Source of Truth (Transactional Outbox):** Every business state transition (demand submission, route proposal, trip confirmation, milestone completion) is committed atomically to PostgreSQL alongside an `outbox_events` record before asynchronous automation (n8n) or real-time sockets are triggered.
3. **Phased Optimization Engine:** Starts with a deterministic, rule-based spatial/temporal clustering engine in TypeScript for immediate MVP reliability, with a clean microservice boundary to plug in **Google OR-Tools** (Capacitated Vehicle Routing Problem with Time Windows — CVRPTW) as daily demand scales.
4. **Mobile-First Resilience for Drivers:** Bengaluru traffic and basement/warehouse dead zones require offline-tolerant driver state transitions, sequential PIN-based boarding check-ins, and lightweight telemetry.

---

## 2. High-Level System Architecture

```
+---------------------------------------------------------------------------------------------------+
|                                        CLIENT LAYER (WEB & PWA)                                   |
|  +-------------------------------+  +-------------------------------+  +-----------------------+  |
|  |   RoutePool Super Admin App   |  |   Company Operations Portal   |  |  Driver Execution PWA |  |
|  |  (/admin/* - Next.js Desktop) |  | (/company/* - Next.js Tenant) |  | (/driver/* - Mobile)  |  |
|  +---------------+---------------+  +---------------+---------------+  +-----------+-----------+  |
+------------------|----------------------------------|------------------------------|--------------+
                   | HTTPS / REST / Server Actions    |                              | HTTPS + WSS
                   v                                  v                              v
+---------------------------------------------------------------------------------------------------+
|                                   EDGE & API GATEWAY LAYER                                        |
|  • Next.js App Router Middleware (Auth.js / Clerk RBAC, Rate Limiting, Tenant Context Injection)  |
|  • Zod Schema Validation Layer & Idempotency Key Guard                                            |
+---------------------------------+------------------------------------+----------------------------+
                                  |                                    |
                                  v                                    v
+---------------------------------------------------+  +--------------------------------------------+
|           CORE MONOLITH (NEXT.JS / NODE)          |  |     REAL-TIME & OPTIMIZATION SERVICES      |
|  • Tenant & Hub Management Service                |  |  • Socket.IO Gateway (Live Trip Status,    |
|  • Demand Intake & Manifest Service               |  |    Driver Milestones & Delay Alerts)       |
|  • Rule-Based Route Clustering Engine (MVP)       |  |  • Python FastAPI + Google OR-Tools Worker |
|  • Trip Lifecycle & Revalidation State Machine    |  |    (CVRPTW Multi-Stop Optimizer - Phase 2) |
|  • Billing, No-Show & Audited Savings Engine      |  +---------------------+----------------------+
+-------------------------+-------------------------+                        |
                          | Prisma ORM + Raw PostGIS                         | Read/Write Proposals
                          v                                                  v
+---------------------------------------------------------------------------------------------------+
|                                     PERSISTENCE & GEO-DATA LAYER                                  |
|  +------------------------------------------------+  +-----------------------------------------+  |
|  |         PostgreSQL 16 + PostGIS 3.4            |  |             Redis / Upstash             |  |
|  |  • Relational Core (Companies, Hubs, Trips)    |  |  • Socket.IO Pub/Sub Adapter            |  |
|  |  • Spatial Polygons (Bengaluru Delivery Zones) |  |  • Distance Matrix API Response Cache   |  |
|  |  • Transactional Outbox & Audit Logs           |  |  • Rate-Limit & Session Store           |  |
|  +-----------------------+------------------------+  +-----------------------------------------+  |
+--------------------------|------------------------------------------------------------------------+
                           | Polling / CDC Worker (HMAC-SHA256 Signed Webhooks)
                           v
+---------------------------------------------------------------------------------------------------+
|                              WORKFLOW AUTOMATION & EXTERNAL APIS                                  |
|  +------------------------------------------------+  +-----------------------------------------+  |
|  |            n8n Automation Engine               |  |          External Integrations          |  |
|  |  • RP-01: Company Onboarding & Approvals       |  |  • Google Maps Platform (Routes,        |  |
|  |  • RP-02: Demand Intake & Manifest Reminders   |  |    Places, Distance Matrix, Static Maps)|  |
|  |  • RP-03: Scheduled Matching Window Trigger    |  |  • WhatsApp Business API / SMS Gateway   |  |
|  |  • RP-04: T-90m Confirmation Escalations       |  |  • Resend / AWS SES (Transactional Mail)|  |
|  |  • RP-05: Breakdown & Delay Ops Alerts         |  |  • AWS S3 / R2 (Invoices & Manifest CSV)|  |
|  |  • RP-06: Trip Completion -> Invoice Gen       |  |                                         |  |
|  +------------------------------------------------+  +-----------------------------------------+  |
+---------------------------------------------------------------------------------------------------+
```

---

## 3. Complete Technology Stack Breakdown

The table below reconciles the **CodeRed'26 Pitch Deck** technologies with the **PRD v2.0** production requirements:

| Layer | Primary Technology | Purpose & Architectural Justification |
| :--- | :--- | :--- |
| **Frontend Framework** | **Next.js 15 (App Router) + React 19** | Unified full-stack framework supporting SSR dashboards, role-based route groups (`/admin`, `/company`, `/driver`), and progressive web app (PWA) capabilities for drivers. |
| **Language** | **TypeScript 5.x (Strict Mode)** | End-to-end type safety across database models, Zod validators, matching algorithms, and UI components. |
| **Styling & UI System** | **Tailwind CSS + shadcn/ui + Lucide Icons** | Enterprise-grade, accessible UI primitives with a custom Bengaluru logistics palette (Deep Navy `#0F172A`, Signal Yellow `#FACC15`, Transit Teal `#0D9488`). |
| **Backend API Layer** | **Next.js Route Handlers + Node.js / Express** | Modular REST APIs and Server Actions protected by middleware RBAC; standalone Express/Node worker process for long-running Socket.IO connections and Outbox polling. |
| **Database & Geo Engine** | **PostgreSQL 16 + PostGIS 3.4** | ACID-compliant transactional storage paired with PostGIS spatial indexing (`GIST`) for canonical Bengaluru delivery zone polygons, hub proximity, and detour calculations. |
| **ORM & Query Layer** | **Prisma ORM** | Type-safe schema migrations, transactional `$transaction` writes for the Outbox pattern, and `$queryRaw` escapes for PostGIS `ST_DWithin` / `ST_Distance` queries. |
| **Route Optimization** | **TypeScript Rule Engine (MVP) → Python + Google OR-Tools (Scale)** | MVP executes deterministic constraint filtering (`<5s` for 500 demands). Phase 2 offloads NP-hard multi-hub CVRPTW routing with two-wheeler capacity constraints to a Python FastAPI + OR-Tools service. |
| **Real-Time Communication** | **Socket.IO + Redis Pub/Sub** | Bi-directional live updates for Driver trip milestones (`PICKUP_COMPLETED`, `AT_ZONE`, `DELAY_REPORTED`), Admin control tower alerts, and Company ETA tracking. |
| **Workflow Automation** | **n8n (Self-Hosted / Cloud)** | Event-driven operational workflows (`RP-01` through `RP-06`) triggered exclusively via idempotent, HMAC-signed Outbox webhooks. |
| **Maps & Geospatial APIs** | **Google Maps Platform (or Mapbox)** | Places Autocomplete for hub onboarding, Distance Matrix API (with Bengaluru traffic models) for detour validation, and Directions Polyline rendering. |
| **Authentication & RBAC** | **Auth.js (NextAuth v5) / Clerk** | Multi-role session management (`SUPER_ADMIN`, `COMPANY_ADMIN`, `DRIVER`), magic-link/OTP driver login, and strict tenant boundary enforcement. |
| **Infrastructure & Hosting** | **AWS (EC2/ECS, RDS PostgreSQL, S3) or Vercel + Managed Postgres** | Containerized deployment via Docker for predictable WebSocket and OR-Tools worker execution, backed by automated daily RDS snapshots. |

---

## 4. Core Data Flows & Operational Pipelines

### 4.1 Shift Pooling & Route Matching Pipeline
1. **Demand Submission (`T - 4 Hours`):**
   * Company Admin submits headcount, two-wheeler count, pickup hub, canonical PostGIS `DeliveryZone`, arrival window, and verified baseline cost.
   * API validates payload via Zod and saves `DeliveryDemand` (`SUBMITTED`) + `OutboxEvent` (`demand.submitted`).
2. **Spatial-Temporal Clustering (`T - 3 Hours`):**
   * Triggered by n8n (`RP-03`) or Admin manual run.
   * **Step A (Spatial Filter):** PostGIS groups demands targeting the same canonical `DeliveryZone` or adjacent zones whose centroids are within `3.5 km`.
   * **Step B (Temporal Filter):** Checks that the intersection of `[earliest_pickup, latest_arrival - estimated_transit_time]` is $\ge 15\text{ mins}$.
   * **Step C (Detour & Capacity Check):** Queries Google Distance Matrix (cached in Redis) to verify shared route distance $\le 1.25\times$ direct hub-to-zone distance, and matches against available fleet (`passenger_capacity` and `two_wheeler_capacity`).
   * **Step D (Optimization):** For $>3$ pickup hubs per cluster, invokes **Google OR-Tools** to compute the minimum-duration pickup sequence including dwell buffers (`5m` passenger van, `15m` bike carrier).
3. **Human-in-the-Loop Approval & Company Confirmation (`T - 90 Mins`):**
   * Super Admin inspects the generated `RouteProposal` on the interactive map (occupancy %, detour %, unit margin) and clicks **Approve**.
   * n8n (`RP-04`) notifies participating companies. Each company sees *only* its own seat allocation and cost split (competitors remain anonymized).
   * If a company rejects or reduces headcount, the **Revalidation Engine** automatically recalculates vehicle fit and flags Admin for downsizing or standby demand merging.

### 4.2 Real-Time Trip Execution & Telemetry (`Socket.IO`)
* **Room Isolation:**
  * `trip:{tripId}:driver` — Full stop sequence, hub supervisor contacts, and rider 4-digit boarding PINs.
  * `trip:{tripId}:company:{companyId}` — Filtered live status and ETA for *that company's* riders only.
  * `admin:control-tower` — Global fleet status, detour anomalies, and breakdown escalations.
* **Offline-First Milestone Queue:** Driver PWA stores milestone clicks (`ARRIVED_HUB`, `BOARDED_RIDER`, `DEPARTED_HUB`, `ARRIVED_ZONE`, `COMPLETED`) in IndexedDB with client timestamps and syncs immediately upon network recovery.

### 4.3 Audited Cost Savings & Billing Pipeline
* Upon `trip.completed`, the Billing Engine computes:
  * **Company Charge:** Based on contract model (`PER_SEAT`, `PER_KM_SLAB`, or `MONTHLY_RETAINER`), enforcing the `T - 90m` no-show commitment rule.
  * **Verified Savings Ledger:**
    $$\text{Verified Savings} = \text{Verified Baseline Cost} - \text{Actual RoutePool Billed Amount}$$
  * Example Benchmark (Bengaluru Dec 2026 Pilot Economics): 24 partners across 4 companies consolidated into one 24-seater shuttle reduces daily fuel expenditure from ₹2,010 (individual two-wheelers at ₹111.68/L) to ₹1,195 (diesel shuttle at ₹99.56/L)—a **~40.5% direct fuel reduction** plus fleet consolidation savings.
* n8n (`RP-06`) generates a branded PDF invoice stored in AWS S3/R2 and emails the company billing contact.

---

## 5. Database Architecture (Core Entities & PostGIS Schema)

```sql
-- Canonical Bengaluru Delivery Micro-Zones (PostGIS)
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE delivery_zones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(32) UNIQUE NOT NULL,          -- e.g., 'BLR-HSR-01', 'BLR-WFD-02'
    name VARCHAR(120) NOT NULL,                -- e.g., 'HSR Layout Sector 1-3'
    city VARCHAR(60) DEFAULT 'Bengaluru',
    boundary GEOMETRY(Polygon, 4326) NOT NULL,
    centroid GEOGRAPHY(Point, 4326) NOT NULL,
    standard_dwell_mins INT DEFAULT 10
);

CREATE INDEX idx_delivery_zones_boundary ON delivery_zones USING GIST (boundary);
CREATE INDEX idx_delivery_zones_centroid ON delivery_zones USING GIST (centroid);
```

### Entity Relationship Summary
* **`companies`** (`id`, `legal_name`, `gstin`, `status`, `billing_model`, `verified_baseline_per_rider_inr`)
* **`users`** (`id`, `company_id` nullable, `role`, `email`, `phone`, `password_hash`)
* **`hubs`** (`id`, `company_id`, `name`, `address`, `location GEOGRAPHY(Point, 4326)`, `supervisor_phone`)
* **`vehicles`** (`id`, `reg_number`, `category`, `passenger_capacity`, `two_wheeler_capacity`, `dwell_buffer_mins`, `status`)
* **`drivers`** (`id`, `user_id`, `license_number`, `status`, `assigned_vehicle_id`)
* **`delivery_demands`** (`id`, `company_id`, `hub_id`, `zone_id`, `shift_date`, `shift_type`, `rider_count`, `bike_count`, `earliest_pickup`, `latest_arrival`, `baseline_cost_inr`, `status`)
* **`trips`** (`id`, `trip_code`, `vehicle_id`, `driver_id`, `zone_id`, `status`, `planned_distance_km`, `detour_ratio`, `scheduled_departure`, `actual_completion`)
* **`trip_allocations`** (`id`, `trip_id`, `company_id`, `demand_id`, `allocated_seats`, `allocated_bikes`, `confirmed_status`, `billed_amount_inr`, `verified_savings_inr`)
* **`trip_passengers`** (`id`, `allocation_id`, `first_name`, `phone`, `boarding_pin`, `checkin_status`, `checked_in_at`)
* **`outbox_events`** (`id`, `event_type`, `aggregate_id`, `payload JSONB`, `processed_at`, `retry_count`)

---

## 6. Security, Privacy & Reliability Controls

1. **Tenant Isolation Middleware:** Every `/api/company/*` endpoint extracts `companyId` strictly from the signed server session—never from client request bodies or query parameters.
2. **Competitor Anonymization:** Shared trip payloads returned to Company Admins strip all sibling `company_id` and `company_name` fields, exposing only aggregate seat occupancy (e.g., *"18 of 24 seats filled"*).
3. **Webhook & Outbox Security:** n8n endpoints validate `X-RoutePool-Signature` (HMAC-SHA256) and deduplicate via `event_id` stored in a `processed_webhooks` table.
4. **API Cost Protection:** Google Distance Matrix calls are hashed by `(origin_geohash, dest_geohash, departure_hour_bucket)` and cached in Redis for 24 hours to prevent redundant billing during re-matching runs.

---

## 7. Phased Deployment Roadmap (Pilot → Scale)

| Phase | Timeline | Engineering Deliverables | Target Milestone |
| :--- | :--- | :--- | :--- |
| **Phase 1: Core Registry** | Weeks 1–2 | Next.js + Auth RBAC, PostGIS Bengaluru Zones, Company Onboarding, Hub Map Picker, Fleet & Driver Registry. | Onboard 3 pilot logistics/3PL operators & 1 leased shuttle. |
| **Phase 2: Matching & Dispatch** | Weeks 3–4 | Demand Intake Form, Deterministic Rule Engine, Admin Route Proposal Map, Company Confirmation & Revalidation flow. | First live pooled shift trips on ORR–Bellandur–HSR corridor. |
| **Phase 3: Live Ops & Automation** | Weeks 5–6 | Driver PWA with 4-digit PIN boarding, Socket.IO status rooms, n8n workflows (`RP-01` to `RP-06`), PDF Invoicing. | Zero manual WhatsApp coordination; automated billing. |
| **Phase 4: OR-Tools Scale** | Weeks 7–8+ | Python FastAPI + Google OR-Tools CVRPTW solver, multi-zone return pooling, Audited Cost Savings executive reports. | Scale to 500+ daily riders across 15+ Bengaluru zones. |