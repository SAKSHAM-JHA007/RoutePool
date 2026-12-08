# RoutePool — Architectural Decisions (Step 0)

This document records the foundational provider and architecture choices for RoutePool MVP / pilot.

## 1. Authentication & Role Access (Deferred / Demo Actor Switcher)

- **Decision:** Real authentication (Auth.js v5 / Clerk / OTP) is **deferred** per founder direction (`"currently do not setup auth i will do it myself"`).
- **Interim Setup:** A temporary demo actor switcher (`src/lib/demo-accounts.ts`) provides fixed demo identities matching `db/seed.sql`:
  - **Super Admin:** `admin1`
  - **Company Admins:** `company1` (SwiftCart Logistics), `company2` (QuickDrop Express), `company3` (UrbanFleet 3PL)
  - **Drivers:** `rpdrivr1` (Ramesh N.), `rpdrivr2` (Suresh K.)
  - **Delivery Partners:** `delb1` (Vikram Gowda / `company1`), `delb2` (Arjun Shetty / `company2`), `delb3` (Manoj Kumar / `company3`)
- **Upgrade Path:** All server queries still enforce `companyId` / `driverId` scoping via a single `getCurrentActor()` helper. When real auth is wired in Step 2, only `getCurrentActor()` needs to read the verified session instead of the demo actor cookie/header.
- **Role Scope Note:** Added `DELIVERY_PARTNER` (`delb1`–`delb3`) alongside the 3 PRD roles (`SUPER_ADMIN`, `COMPANY_ADMIN`/`COMPANY_OPERATOR`, `DRIVER`) to support the `delboy` boarding-pass & shuttle view.

## 2. Maps & Geospatial Provider

- **Decision:** **Google Maps Platform** (Places Autocomplete, Distance Matrix API, Directions API) with response caching.
- **Rationale:** Best address/POI resolution and Bengaluru traffic-aware ETA accuracy for micro-hubs (Whitefield, ORR, Koramangala, HSR Layout).
- **Cost & Reliability Guardrails:** Distance Matrix lookups are keyed by `(origin_geohash, dest_geohash, departure_hour_bucket)` and cached so matching re-runs do not trigger duplicate API billing.

## 3. Transactional Email Provider (Deferred)

- **Decision:** Email provider integration (Resend / AWS SES) and n8n webhook delivery are **deferred** for now per founder direction.
- **Interim Setup:** Business state changes still record `outbox_events` rows in PostgreSQL so workflows (`RP-01` to `RP-06`) can be connected cleanly in Step 12 without schema changes.

## 4. Database & Persistence

- **Decision:** **Owner-managed PostgreSQL 16 + PostGIS** defined via canonical SQL DDL (`db/schema.sql`) and demo seed (`db/seed.sql`), mirrored by `prisma/schema.prisma`.
- **Rationale:** Founder provisions and runs the PostgreSQL instance directly. Monetary values are stored as integer paise (`INR * 100`), timestamps as UTC `TIMESTAMPTZ` (formatted to `Asia/Kolkata` in the UI), and every company-owned table includes an indexed `company_id`.
