export type DemoRole = 'SUPER_ADMIN' | 'COMPANY_ADMIN' | 'DRIVER' | 'DELIVERY_PARTNER';

export interface DemoAccount {
  username:
    | 'admin1'
    | 'company1'
    | 'company2'
    | 'company3'
    | 'rpdrivr1'
    | 'rpdrivr2'
    | 'delb1'
    | 'delb2'
    | 'delb3';
  userId: string;
  fullName: string;
  role: DemoRole;
  companyId: string | null;
  companyCode: string | null;
  companyName: string | null;
  driverId: string | null;
  riderCode: string | null;
  defaultRoute: '/admin' | '/company' | '/driver' | '/partner';
}

export const DEMO_ACTOR_COOKIE = 'rp_demo_actor';

export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  {
    username: 'admin1',
    userId: '33333333-3333-4333-8333-333333333000',
    fullName: 'RoutePool Control Admin',
    role: 'SUPER_ADMIN',
    companyId: null,
    companyCode: null,
    companyName: null,
    driverId: null,
    riderCode: null,
    defaultRoute: '/admin',
  },
  {
    username: 'company1',
    userId: '33333333-3333-4333-8333-333333333001',
    fullName: 'Ananya Rao (Company 1)',
    role: 'COMPANY_ADMIN',
    companyId: '22222222-2222-4222-8222-222222222001',
    companyCode: 'company1',
    companyName: 'SwiftCart Logistics',
    driverId: null,
    riderCode: null,
    defaultRoute: '/company',
  },
  {
    username: 'company2',
    userId: '33333333-3333-4333-8333-333333333002',
    fullName: 'Karthik Nair (Company 2)',
    role: 'COMPANY_ADMIN',
    companyId: '22222222-2222-4222-8222-222222222002',
    companyCode: 'company2',
    companyName: 'QuickDrop Express',
    driverId: null,
    riderCode: null,
    defaultRoute: '/company',
  },
  {
    username: 'company3',
    userId: '33333333-3333-4333-8333-333333333003',
    fullName: 'Meera Hegde (Company 3)',
    role: 'COMPANY_ADMIN',
    companyId: '22222222-2222-4222-8222-222222222003',
    companyCode: 'company3',
    companyName: 'UrbanFleet 3PL',
    driverId: null,
    riderCode: null,
    defaultRoute: '/company',
  },
  {
    username: 'rpdrivr1',
    userId: '33333333-3333-4333-8333-333333333011',
    fullName: 'Ramesh N. (Driver 1)',
    role: 'DRIVER',
    companyId: null,
    companyCode: null,
    companyName: null,
    driverId: '77777777-7777-4777-8777-777777777001',
    riderCode: null,
    defaultRoute: '/driver',
  },
  {
    username: 'rpdrivr2',
    userId: '33333333-3333-4333-8333-333333333012',
    fullName: 'Suresh K. (Driver 2)',
    role: 'DRIVER',
    companyId: null,
    companyCode: null,
    companyName: null,
    driverId: '77777777-7777-4777-8777-777777777002',
    riderCode: null,
    defaultRoute: '/driver',
  },
  {
    username: 'delb1',
    userId: '33333333-3333-4333-8333-333333333021',
    fullName: 'Vikram Gowda (DelB 1)',
    role: 'DELIVERY_PARTNER',
    companyId: '22222222-2222-4222-8222-222222222001',
    companyCode: 'company1',
    companyName: 'SwiftCart Logistics',
    driverId: null,
    riderCode: 'SC-4092',
    defaultRoute: '/partner',
  },
  {
    username: 'delb2',
    userId: '33333333-3333-4333-8333-333333333022',
    fullName: 'Arjun Shetty (DelB 2)',
    role: 'DELIVERY_PARTNER',
    companyId: '22222222-2222-4222-8222-222222222002',
    companyCode: 'company2',
    companyName: 'QuickDrop Express',
    driverId: null,
    riderCode: 'QD-2104',
    defaultRoute: '/partner',
  },
  {
    username: 'delb3',
    userId: '33333333-3333-4333-8333-333333333023',
    fullName: 'Manoj Kumar (DelB 3)',
    role: 'DELIVERY_PARTNER',
    companyId: '22222222-2222-4222-8222-222222222003',
    companyCode: 'company3',
    companyName: 'UrbanFleet 3PL',
    driverId: null,
    riderCode: 'UF-8831',
    defaultRoute: '/partner',
  },
] as const;

// ponytail: temporary demo-actor lookup until real auth replaces cookie selection in Step 2.
// Fails closed (returns null) when unauthenticated or unknown so callers never silently default to SUPER_ADMIN.
export function resolveDemoAccount(username?: string | null): DemoAccount | null {
  if (!username) return null;
  return DEMO_ACCOUNTS.find((account) => account.username === username) ?? null;
}
