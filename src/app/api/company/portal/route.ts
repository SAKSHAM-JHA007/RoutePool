import { NextRequest, NextResponse } from 'next/server';
import { jsonError } from '@/lib/api-response';
import { assertCompanyActor, getRequestActor } from '@/lib/auth';
import { getCompanyOverview } from '@/lib/store';

export async function GET(req: NextRequest) {
  try {
    const { companyId } = assertCompanyActor(getRequestActor(req));
    return NextResponse.json(getCompanyOverview(companyId));
  } catch (err) {
    return jsonError(err);
  }
}
