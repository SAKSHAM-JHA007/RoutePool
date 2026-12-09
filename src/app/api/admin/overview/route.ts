import { NextRequest, NextResponse } from 'next/server';
import { jsonError } from '@/lib/api-response';
import { assertSuperAdmin, getRequestActor } from '@/lib/auth';
import { getAdminOverview } from '@/lib/store';
import { hydrateStoreFromDb } from '@/lib/store-db';

export async function GET(req: NextRequest) {
  try {
    const actor = getRequestActor(req);
    assertSuperAdmin(actor);
    await hydrateStoreFromDb();
    return NextResponse.json(getAdminOverview());
  } catch (err) {
    return jsonError(err);
  }
}
