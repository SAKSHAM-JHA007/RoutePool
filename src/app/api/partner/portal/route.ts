import { NextRequest, NextResponse } from 'next/server';
import { jsonError } from '@/lib/api-response';
import { assertPartnerActor, getRequestActor } from '@/lib/auth';
import { getPartnerOverview } from '@/lib/store';

export async function GET(req: NextRequest) {
  try {
    const { userId } = assertPartnerActor(getRequestActor(req));
    return NextResponse.json(getPartnerOverview(userId));
  } catch (err) {
    return jsonError(err);
  }
}
