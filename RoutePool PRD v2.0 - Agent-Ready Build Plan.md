# RoutePool PRD v2.0 (Agent-Ready)

B2B shared transportation for last-mile delivery partners. Initial market: Bengaluru, India. Responsive web app. Status: MVP / pilot.

## 1. How the build agent must work

This document is both the product spec and the work order. The agent builds in numbered steps (Section 13).

**Rules for the agent**

1. Work on ONE step at a time. Do not start a step until the previous step is reported and approved.
2. Before coding a step, restate its goal and list the files and tables you plan to touch.
3. Do not add features outside the current step or outside MVP scope (Section 3).
4. If a requirement is ambiguous or conflicts with another, stop and ask. Do not guess silently.
5. Every step ends with: tests passing, lint and typecheck clean, and a written report in the template below.
6. Never use dummy or hardcoded numbers in dashboards. Seed data is allowed only in a clearly labelled seed script.
7. All business state lives in PostgreSQL. n8n only reacts to events and never holds source-of-truth data.

**Report template (the agent must post this after every step)**

- Step number and name
- What I built (3 to 8 bullets, plain language)
- Files and migrations added or changed
- How to verify (exact commands and URLs, with test accounts)
- Acceptance criteria: each one marked Pass or Fail
- Decisions I made and assumptions I used
- Known gaps, risks, or questions for the founder
- Proposed next step

## 2. Product summary

RoutePool lets multiple logistics companies share vehicles that carry their delivery partners from agreed pickup hubs to common delivery zones, and back.

**Core principle: RoutePool shares transportation, not delivery operations.** It never combines parcels, orders, or customers, and delivery partners keep working for their own employer and app.

Tagline: One ride. Multiple companies. Smarter delivery operations.

## 3. Scope

**In MVP**

- Auth with three roles, company approval flow, hubs, zones, demands
- Rule-based matching producing proposals for admin review
- Admin approval, company confirmation, trip lifecycle with driver status updates
- Vehicles, drivers, basic cost allocation, invoices (record and PDF), savings report
- Email notifications through the outbox and n8n

**Out of MVP**

AI or ML routing, autonomous dispatch, live GPS, native apps, automated payments, public marketplace, parcel tracking, multi-city.

**Two-wheeler transport:** the original PRD listed it both in the MVP demand form and in future expansion. Decision: the demand form captures the fields, but matching treats any demand with two-wheelers as unmatchable unless a vehicle has an explicitly configured two-wheeler capacity. Recommended pilot: passengers only. Legal check required (Section 10).

## 4. Roles and permissions

| Capability | Super Admin | Company Admin | Driver |
| --- | --- | --- | --- |
| Approve, reject, suspend companies | Yes | No | No |
| Manage own company profile and hubs | View all | Own only | No |
| Submit and edit demands | View all | Own only, before Proposed | No |
| Run matching, approve proposals | Yes | No | No |
| Confirm or reject allocation | No | Own allocation only | No |
| Manage vehicles, drivers, zones, rates | Yes | No | No |
| Update trip status | Yes (override) | No | Assigned trips only |
| View invoices | All | Own only | No |
| View passenger details | Minimal, as needed | Own riders only | Assigned trip manifest only |

Every query on company-owned data must filter by company ID server-side. Add automated tests that prove Company A cannot read or write Company B data, and a driver cannot read an unassigned trip.

Company users: allow multiple users per company. Roles: Company Admin and Company Operator (cannot see billing). Drivers log in by phone OTP or password, configurable.

## 5. Key product decisions (resolving gaps in v1.0)

| Topic | Decision |
| --- | --- |
| Destination | Use an admin-managed **Zone** entity (name, polygon or centre plus radius), not free-text locality. Demands pick a zone. |
| Time | Store UTC, display IST. Date and time inputs are validated against IST. |
| Money | INR, stored as integer paise. |
| Matching cutoff | Admin-configurable cutoff time per pickup date (default 18:00 the day before). Demands after cutoff go to next window or manual review. |
| Trip legs | A Trip has two Legs: Outbound and Return. Return pooling only when return windows overlap; otherwise return legs are separate or the vehicle returns empty and is costed as such. |
| Passenger data | Companies submit counts at demand time. Names and phones (rider ID, first name, masked phone) are added only after confirmation, visible only to that company, the admin, and the assigned driver during the trip window. Auto-masked after 30 days. |
| Baseline cost | Stored as a documented BaselineCost record (Section 8). Without one, savings show as Not Available, never as zero or an estimate. |

## 6. Domain model and state machines

**Entities:** Company, User, Hub, Zone, Demand, Vehicle, VehicleType, Driver, Trip, TripLeg, TripAllocation, TripPassenger, TripEvent, RateCard, BaselineCost, Invoice, InvoiceLine, Payment, Notification, AuditLog, OutboxEvent, ProcessedEvent.

Every company-owned table carries company\_id and indexed ownership checks.

**Demand status:** Pending, Under Review, Matched, Proposed, Confirmed, Cancelled, Expired.

- Editable by company only in Pending or Under Review.
- Moves to Matched when included in a draft proposal, Proposed when the admin releases it to companies, Confirmed when its allocation is confirmed.
- If a proposal is rejected or its trip is cancelled, linked demands return to Pending with an audit entry.

**Trip status:** Proposed, Awaiting Company Confirmation, Confirmed, Vehicle Assigned, Driver Assigned, In Progress, Return Journey, Completed, Cancelled.

- Transitions are enforced in one backend service. No UI or n8n workflow may set status directly.
- Confirmed requires: all participating companies confirmed, or admin has removed non-confirming companies and revalidated feasibility.
- Dispatch (In Progress) requires: Vehicle Assigned, Driver Assigned, and admin approval.
- Each transition writes a TripEvent and an AuditLog row.

**Confirmation rules**

- Confirmation window is configurable (default 4 hours). On expiry, the allocation is flagged and admin decides.
- If a company rejects or reduces its count, the system recomputes capacity, detour, and cost. If infeasible, the trip returns to admin for modification or cancellation.
- Concurrency: use database transactions and row locks so a demand can belong to only one active trip, and a vehicle or driver to only one overlapping trip.

## 7. Matching engine (rule-based, v1)

All thresholds live in a Settings table and are admin-editable. The defaults below are starting assumptions to be tuned in the pilot.

**Mandatory checks (all must pass, otherwise no proposal)**

1. Same Zone (or zones marked as adjacent by admin).
2. Pickup windows overlap by at least 15 minutes (default).
3. Pickup hubs within 4 km of each other, or total detour under 20 percent of direct distance and under 20 minutes (defaults).
4. Total passengers do not exceed the capacity of an available vehicle type.
5. Two-wheeler needs are supported by the actual vehicle configuration, or the demand is excluded.
6. Return windows are compatible, or return is explicitly costed as separate or empty.
7. Companies involved are Approved and not Suspended.
8. Estimated cost per passenger is less than or equal to the company's documented baseline, where a baseline exists.

**Algorithm outline:** group demands by zone and date, sort by earliest pickup, greedily build clusters that satisfy every check, choose the smallest vehicle type that fits, order pickups by nearest-neighbour from the farthest hub toward the zone, then compute distance, time, and cost via the maps provider (cache results).

**Output (a Proposal)** contains: route ID, companies and counts, pickup sequence with times, zone, departure and arrival, return schedule, vehicle type, total passengers, capacity utilisation, distance, cost, per-company allocation, and savings (labelled Estimated, with the baseline used). Each proposal stores which checks passed and their values, so admin can see why it was created. Matching is idempotent: re-running does not duplicate proposals.

**Tests:** unit tests for every check, including edge cases (exactly at threshold, same locality name but different zones, capacity off by one).

## 8. Billing and savings

**Rate cards:** per-passenger, per-trip, monthly contract, company-specific override. Effective-dated and versioned so old invoices stay reproducible.

**Default cost allocation for shared trips:** total trip cost split in proportion to each company's passenger-kilometres, with a configurable minimum charge. Admin can choose a different model per company contract. The allocation formula and inputs are stored on each TripAllocation.

**Invoices:** generated from completed trips via the backend only, with GST fields (GSTIN, HSN or SAC, tax breakup), sequential invoice numbers, PDF download, statuses Draft, Issued, Paid, Overdue, Void. Payments are recorded manually in MVP. Confirm GST and e-invoicing needs with an accountant before the pilot.

**BaselineCost record:** company, zone or route, period, baseline cost per passenger or per trip, source (invoice, contract, declaration), supporting document, entered by, verified by admin (Yes or No).

**Savings**

- Total Savings = Baseline Cost minus Actual RoutePool Cost
- Savings % = Total Savings divided by Baseline Cost times 100
- Label Estimated when computed before trip completion or against an unverified baseline. Label Actual only for completed trips with a verified baseline. If no baseline exists, show Not Available.

**Operational metrics:** cost per passenger, cost per passenger-km, occupancy (passengers divided by capacity), empty vehicle km, on-time departure rate.

## 9. Automation and events (n8n)

- Pattern: write business change and OutboxEvent in one DB transaction. A dispatcher sends outbox rows to n8n webhooks.
- Events carry event ID, type, version, timestamp, and company-scoped payload. Webhooks are signed (HMAC) with timestamp check. Receivers store processed event IDs to ignore duplicates.
- Retries: exponential backoff, maximum attempts, then dead-letter status visible to admin.
- n8n calls back only authenticated backend endpoints and never writes to the database directly.
- Channel for MVP: email. WhatsApp and SMS later, noting WhatsApp Business templates and India SMS DLT registration lead times.
- Workflows: RP-01 onboarding, RP-02 demand intake, RP-03 matching schedule, RP-04 trip confirmation and reminders, RP-05 trip operations alerts, RP-06 billing on completion. Each has a documented event contract and a failure path.
- Live GPS later goes through the backend, not n8n.

## 10. Security, privacy, and compliance

**Security:** server-side authorisation on every route and API, Zod validation, rate limiting on auth, secure sessions, CSRF protection, secrets in environment variables, audit logs for approvals, status changes, rate changes, invoice actions, and data exports.

**Privacy:** data minimisation, per-company isolation, retention and masking of passenger data, a data deletion path. Check obligations under India's Digital Personal Data Protection Act, 2023.

**Legal and operational checks before any live pilot (founder action, outside the build):**

- Vehicle permits and licensing for carrying paying passengers for hire in Karnataka
- Passenger accident and liability insurance
- Whether carrying two-wheelers on the vehicle is lawful and insured
- Driver verification and working-hours rules
- Contract terms between RoutePool and companies: no-show rules, cancellation fees, liability, data sharing
- GST treatment of the service

## 11. Non-functional requirements

- Paginated tables, indexed queries, map components lazy-loaded
- Error tracking and structured logging; a health endpoint
- Daily database backups and a tested restore
- Accessibility: keyboard navigation, WCAG AA contrast, labels on all inputs
- Driver screens usable one-handed on a low-end Android phone
- Test pyramid: unit (matching, billing, state machine), integration (APIs and isolation), a few end-to-end flows (Playwright)
- Environments: local, staging, production, each with its own database and secrets

## 12. UI and design direction

Premium, minimal, enterprise logistics. Deep navy or charcoal for chrome, white or soft grey for content. Teal or green for confirmed, amber for pending, red for cancelled or failed; never colour alone, always pair with text or icon. Strong type hierarchy, consistent spacing, one shared component library across admin, company, and driver views. Map-first for hubs, routes, and trips. Pick one font pair and a spacing scale in Step 1 and record them in a short design tokens file so every later screen reuses them.

## 13. Build plan: step by step

Each step has a goal, tasks, acceptance criteria (AC), and ends with the report template from Section 1. Stop after every step and wait for approval.

### Step 0: Foundation and decisions

**Goal:** a running skeleton and the open decisions locked.

- Create Next.js (TypeScript, Tailwind, shadcn/ui), ESLint, Prettier, Vitest, Playwright, CI on GitHub
- Connect managed PostgreSQL with Prisma; add environment validation
- Create a DECISIONS.md capturing auth provider, maps provider, and email provider choices with reasons

AC: app boots locally and on Vercel preview; CI runs lint, typecheck, tests; DB migration applies; DECISIONS.md exists.

### Step 1: Design system and public site

- Design tokens, layout shells for public, admin, company, driver, status badge, data table, empty and error states
- Public pages: /, /about, /how-it-works, /contact

AC: all pages responsive at 360px and 1280px; accessibility check passes; no placeholder lorem text.

### Step 2: Authentication and RBAC

- Auth with roles, sessions, password reset, route guards, company-scoped query helper
- Company registration creating a Pending company; admin seed account
- Isolation test suite

AC: unauthenticated users are redirected; Company A cannot access Company B data (automated test); pending company cannot reach demand pages.

### Step 3: Company approval and admin companies module

- /admin/companies and detail: approve, reject, suspend, with reason and audit log
- Registration fields per v1.0 Module 3; outbox event for RP-01 (no n8n yet)

AC: status changes are audited; suspended company is blocked at login or action level; list is paginated and searchable.

### Step 4: Hubs and zones

- Company hub CRUD with map picker and coordinate validation; admin zone management
- Enable PostGIS if used

AC: company sees only own hubs; zones selectable in forms; invalid coordinates rejected.

### Step 5: Demand management

- Demand form and list with all fields, Zod and server validation (earliest, preferred, latest times consistent; counts positive; date not in past; after-cutoff handling)
- Edit and cancel rules by status; status history

AC: invalid times rejected; edits blocked after Proposed; cancellations audited; admin demand view with filters.

### Step 6: Dashboards with real data

- Admin and company dashboards computed from the database; empty states when no data

AC: each statistic has a test comparing it with a known seeded dataset; no hardcoded values.

### Step 7: Vehicles, vehicle types, drivers

- Configurable vehicle types, vehicle CRUD (capacity, two-wheeler capacity, insurance and permit expiry, maintenance status), driver CRUD, availability

AC: expired insurance or permit blocks assignment; driver cannot be double-booked (tested).

### Step 8: Matching engine

- Settings table for thresholds; matching service per Section 7; proposal storage with check results; manual re-run (idempotent)

AC: unit tests for every mandatory check; same-locality-name different-zone case produces no proposal; re-running does not duplicate; each proposal shows its reasoning.

### Step 9: Admin route and trip management

- Proposals list, map view, comparison, modify, approve, reject; trip state machine service with row-locking

AC: illegal transitions rejected; no dispatch without approvals; vehicle and driver overlap prevented; all actions audited.

### Step 10: Company confirmation

- Company trip views, confirm, reject, request change; revalidation of feasibility; confirmation timeout

AC: companies see only their allocation; reject or reduction triggers revalidation; rival-company rider data never exposed (tested).

### Step 11: Driver module and trip tracking

- Driver dashboard, assigned trips, manifest (minimal data), status buttons: start, pickup done, arrived, return, complete; delay and breakdown report

AC: driver sees only assigned trips; each status change logs a TripEvent with timestamp; usable on a 360px screen.

### Step 12: Outbox, n8n workflows, notifications

- Outbox dispatcher, signed webhooks, duplicate protection, retries, dead-letter view; build RP-01 to RP-06 with email

AC: duplicate delivery is ignored; failed delivery retries then dead-letters; replaying an event does not double-notify.

### Step 13: Billing and rates

- Rate cards, allocation per Section 8, invoice generation on completion, PDF download, manual payments, company billing view

AC: calculations match hand-computed fixtures; old invoices unchanged after a rate change; company sees only own invoices.

### Step 14: Savings analytics and reports

- BaselineCost capture and verification, savings and operational metrics, Estimated vs Actual labelling, CSV export

AC: no baseline shows Not Available; formulas verified by tests; labels correct.

### Step 15: Hardening and pilot readiness

- Security review, performance pass, backup restore test, error monitoring, end-to-end tests for the full flow (register, approve, demand, match, approve, confirm, trip, invoice), pilot runbook and seed-free production setup

AC: full flow passes end to end; restore test documented; runbook written; legal checklist (Section 10) handed to founder.

## 14. Pilot success metrics and targets

Set targets with the founder before launch. Suggested starting points: at least 3 onboarded companies; at least 60 percent average vehicle occupancy; verified cost per passenger lower than documented baselines; on-time departure at least 90 percent; return trip completion at least 95 percent. Primary metric: verified transportation cost reduction without hurting reliability.

## 15. Open questions for the founder

1. Do you already have two or more companies willing to share baseline cost data for the pilot?
2. Own fleet, rented vehicles, or contracted operators? This changes cost modelling.
3. Which zones and hubs will the pilot cover?
4. Passenger names: will companies share them, or only counts plus rider IDs?
5. Preferred auth provider, maps provider, and email provider?
6. Who handles legal, insurance, and GST review, and by when?
