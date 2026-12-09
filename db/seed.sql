-- RoutePool Demo Seed Script (LOCAL / DEMO ONLY — never run in production)
-- Seeds demo actors requested for pre-auth development:
--   Super Admin:      admin1
--   Demo Companies:   company1, company2, company3
--   Demo Drivers:     rpdrivr1, rpdrivr2
--   Delivery Partners: delb1, delb2, delb3

BEGIN;

-- 1. Matching & operational threshold defaults (PRD Section 7)
INSERT INTO settings (key, value, description) VALUES
  ('matching.min_pickup_overlap_mins', '15', 'Minimum pickup window overlap in minutes'),
  ('matching.max_hub_distance_km', '4.0', 'Maximum pickup hub proximity radius in km'),
  ('matching.max_detour_percent', '20', 'Maximum route detour percentage over direct distance'),
  ('matching.max_detour_mins', '20', 'Maximum detour duration in minutes'),
  ('matching.cutoff_ist_hhmm', '"18:00"', 'Day-before demand cutoff time in IST'),
  ('trip.confirmation_window_mins', '240', 'Default company confirmation window (4 hours)')
ON CONFLICT (key) DO NOTHING;

-- 2. Canonical Bengaluru Delivery Zones
INSERT INTO delivery_zones (id, code, name, city, centroid_lat, centroid_lng, radius_km, adjacent_zone_codes)
VALUES
  ('11111111-1111-4111-8111-111111111001', 'BLR-KRM-01', 'Koramangala Blocks 1-4', 'Bengaluru', 12.9352, 77.6245, 3.00, ARRAY['BLR-HSR-01']),
  ('11111111-1111-4111-8111-111111111002', 'BLR-HSR-01', 'HSR Layout Sectors 1-3', 'Bengaluru', 12.9121, 77.6446, 3.20, ARRAY['BLR-KRM-01', 'BLR-BLD-01']),
  ('11111111-1111-4111-8111-111111111003', 'BLR-BLD-01', 'Bellandur & Ecospace ORR', 'Bengaluru', 12.9279, 77.6762, 3.50, ARRAY['BLR-HSR-01', 'BLR-WFD-01']),
  ('11111111-1111-4111-8111-111111111004', 'BLR-WFD-01', 'Whitefield ITPL Corridor', 'Bengaluru', 12.9698, 77.7499, 4.00, ARRAY['BLR-BLD-01'])
ON CONFLICT (code) DO NOTHING;

-- 3. Demo Companies (company1, company2, company3)
INSERT INTO companies (id, code, legal_name, trade_name, gstin, contact_email, contact_phone, billing_model, status)
VALUES
  ('22222222-2222-4222-8222-222222222001', 'company1', 'SwiftCart Logistics Pvt Ltd', 'SwiftCart Logistics', '29AABCS1234F1Z5', 'ops@company1.demo', '+919845000001', 'PER_PASSENGER', 'APPROVED'),
  ('22222222-2222-4222-8222-222222222002', 'company2', 'QuickDrop Express India Pvt Ltd', 'QuickDrop Express', '29AABCQ5678G1Z2', 'ops@company2.demo', '+919845000002', 'PER_PASSENGER', 'APPROVED'),
  ('22222222-2222-4222-8222-222222222003', 'company3', 'UrbanFleet 3PL Solutions Pvt Ltd', 'UrbanFleet 3PL', '29AABCU9012H1Z8', 'ops@company3.demo', '+919845000003', 'PER_TRIP', 'APPROVED')
ON CONFLICT (code) DO NOTHING;

-- 4. Demo Users (admin1, company1..3, rpdrivr1..2, delb1..3)
INSERT INTO users (id, company_id, username, full_name, role, email, phone, rider_code)
VALUES
  ('33333333-3333-4333-8333-333333333000', NULL, 'admin1', 'RoutePool Control Admin', 'SUPER_ADMIN', 'admin@routepool.demo', '+919800000000', NULL),
  ('33333333-3333-4333-8333-333333333001', '22222222-2222-4222-8222-222222222001', 'company1', 'Ananya Rao (Company 1)', 'COMPANY_ADMIN', 'company1@routepool.demo', '+919845000001', NULL),
  ('33333333-3333-4333-8333-333333333002', '22222222-2222-4222-8222-222222222002', 'company2', 'Karthik Nair (Company 2)', 'COMPANY_ADMIN', 'company2@routepool.demo', '+919845000002', NULL),
  ('33333333-3333-4333-8333-333333333003', '22222222-2222-4222-8222-222222222003', 'company3', 'Meera Hegde (Company 3)', 'COMPANY_ADMIN', 'company3@routepool.demo', '+919845000003', NULL),
  ('33333333-3333-4333-8333-333333333011', NULL, 'rpdrivr1', 'Ramesh N. (Driver 1)', 'DRIVER', 'rpdrivr1@routepool.demo', '+919845100001', NULL),
  ('33333333-3333-4333-8333-333333333012', NULL, 'rpdrivr2', 'Suresh K. (Driver 2)', 'DRIVER', 'rpdrivr2@routepool.demo', '+919845100002', NULL),
  ('33333333-3333-4333-8333-333333333021', '22222222-2222-4222-8222-222222222001', 'delb1', 'Vikram Gowda (DelB 1)', 'DELIVERY_PARTNER', 'delb1@routepool.demo', '+919845200001', 'SC-4092'),
  ('33333333-3333-4333-8333-333333333022', '22222222-2222-4222-8222-222222222002', 'delb2', 'Arjun Shetty (DelB 2)', 'DELIVERY_PARTNER', 'delb2@routepool.demo', '+919845200002', 'QD-2104'),
  ('33333333-3333-4333-8333-333333333023', '22222222-2222-4222-8222-222222222003', 'delb3', 'Manoj Kumar (DelB 3)', 'DELIVERY_PARTNER', 'delb3@routepool.demo', '+919845200003', 'UF-8831')
ON CONFLICT (username) DO NOTHING;

-- 5. Demo Hubs (Bengaluru)
INSERT INTO hubs (id, company_id, name, address, lat, lng, supervisor_name, supervisor_phone)
VALUES
  ('44444444-4444-4444-8444-444444444001', '22222222-2222-4222-8222-222222222001', 'Whitefield Mother Hub (Bay 2)', 'EPIP Zone, Whitefield, Bengaluru 560066', 12.9716, 77.7412, 'Prakash M', '+919845300001'),
  ('44444444-4444-4444-8444-444444444002', '22222222-2222-4222-8222-222222222002', 'Hoodi Fulfillment Point', 'Hoodi Main Rd, Whitefield, Bengaluru 560048', 12.9915, 77.7162, 'Deepak S', '+919845300002'),
  ('44444444-4444-4444-8444-444444444003', '22222222-2222-4222-8222-222222222003', 'Marathahalli Dispatch Yard', 'Kundalahalli ORR, Marathahalli, Bengaluru 560037', 12.9610, 77.7070, 'Nithin R', '+919845300003')
ON CONFLICT (id) DO NOTHING;

-- 6. Vehicle Types, Vehicles, and Drivers (rpdrivr1, rpdrivr2)
INSERT INTO vehicle_types (id, code, name, passenger_capacity, two_wheeler_capacity, dwell_buffer_mins, base_cost_per_km_paise)
VALUES
  ('55555555-5555-4555-8555-555555555001', 'TT-12', 'Force Traveller 12-Seater', 12, 0, 5, 2800),
  ('55555555-5555-4555-8555-555555555002', 'SHUTTLE-24', '24-Seater Staff Shuttle', 24, 0, 5, 4200)
ON CONFLICT (code) DO NOTHING;

INSERT INTO vehicles (id, vehicle_type_id, reg_number, passenger_capacity, two_wheeler_capacity, insurance_expires_on, permit_expires_on, status)
VALUES
  ('66666666-6666-4666-8666-666666666001', '55555555-5555-4555-8555-555555555002', 'KA-01-4821', 24, 0, '2027-06-30', '2027-12-31', 'ACTIVE'),
  ('66666666-6666-4666-8666-666666666002', '55555555-5555-4555-8555-555555555001', 'KA-03-7714', 12, 0, '2027-08-15', '2027-11-30', 'ACTIVE')
ON CONFLICT (reg_number) DO NOTHING;

INSERT INTO drivers (id, user_id, license_number, license_expires_on, assigned_vehicle_id, status)
VALUES
  ('77777777-7777-4777-8777-777777777001', '33333333-3333-4333-8333-333333333011', 'KA01-2020-0048211', '2029-05-20', '66666666-6666-4666-8666-666666666001', 'AVAILABLE'),
  ('77777777-7777-4777-8777-777777777002', '33333333-3333-4333-8333-333333333012', 'KA03-2019-0077142', '2028-11-10', '66666666-6666-4666-8666-666666666002', 'AVAILABLE')
ON CONFLICT (license_number) DO NOTHING;

-- 7. Delivery Partners / Riders (delb1, delb2, delb3)
INSERT INTO delivery_partners (id, user_id, company_id, hub_id, preferred_zone_id, rider_code, full_name, phone)
VALUES
  ('88888888-8888-4888-8888-888888888001', '33333333-3333-4333-8333-333333333021', '22222222-2222-4222-8222-222222222001', '44444444-4444-4444-8444-444444444001', '11111111-1111-4111-8111-111111111001', 'SC-4092', 'Vikram Gowda', '+919845200001'),
  ('88888888-8888-4888-8888-888888888002', '33333333-3333-4333-8333-333333333022', '22222222-2222-4222-8222-222222222002', '44444444-4444-4444-8444-444444444002', '11111111-1111-4111-8111-111111111001', 'QD-2104', 'Arjun Shetty', '+919845200002'),
  ('88888888-8888-4888-8888-888888888003', '33333333-3333-4333-8333-333333333023', '22222222-2222-4222-8222-222222222003', '44444444-4444-4444-8444-444444444003', '11111111-1111-4111-8111-111111111001', 'UF-8831', 'Manoj Kumar', '+919845200003')
ON CONFLICT (rider_code) DO NOTHING;

COMMIT;
