import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { DEMO_ACTOR_COOKIE, resolveDemoAccount, type DemoAccount } from './demo-accounts';

// ponytail: temporary demo actor resolution until real Auth.js/Clerk session is wired in.
export async function getServerActor(): Promise<DemoAccount | null> {
  const cookieStore = await cookies();
  const username = cookieStore.get(DEMO_ACTOR_COOKIE)?.value;
  return resolveDemoAccount(username);
}

export function getRequestActor(req: NextRequest): DemoAccount | null {
  const allowHeaderOverride = process.env.NODE_ENV !== 'production';
  const headerUsername = allowHeaderOverride ? req.headers.get('x-demo-actor') : null;
  const cookieUsername = req.cookies.get(DEMO_ACTOR_COOKIE)?.value;
  return resolveDemoAccount(headerUsername ?? cookieUsername);
}

function requireActor(actor: DemoAccount | null): DemoAccount {
  if (!actor) {
    throw new Error('Unauthorized: Select a demo account first');
  }
  return actor;
}

export function assertSuperAdmin(actor: DemoAccount | null): DemoAccount {
  const authed = requireActor(actor);
  if (authed.role !== 'SUPER_ADMIN') {
    throw new Error('Forbidden: Super Admin access required');
  }
  return authed;
}

export function assertCompanyActor(actor: DemoAccount | null): {
  actor: DemoAccount;
  companyId: string;
} {
  const authed = requireActor(actor);
  if (authed.role !== 'COMPANY_ADMIN' || !authed.companyId) {
    throw new Error('Forbidden: Company Portal access required');
  }
  return { actor: authed, companyId: authed.companyId };
}

export function assertDriverActor(actor: DemoAccount | null): {
  actor: DemoAccount;
  driverId: string;
} {
  const authed = requireActor(actor);
  if (authed.role !== 'DRIVER' || !authed.driverId) {
    throw new Error('Forbidden: Driver Portal access required');
  }
  return { actor: authed, driverId: authed.driverId };
}

export function assertPartnerActor(actor: DemoAccount | null): {
  actor: DemoAccount;
  userId: string;
} {
  const authed = requireActor(actor);
  if (authed.role !== 'DELIVERY_PARTNER') {
    throw new Error('Forbidden: Delivery Partner Portal access required');
  }
  return { actor: authed, userId: authed.userId };
}
