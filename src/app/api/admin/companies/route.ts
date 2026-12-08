import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assertJsonSameOrigin, jsonError } from '@/lib/api-response';
import { assertSuperAdmin, getRequestActor } from '@/lib/auth';
import { setCompanyStatus } from '@/lib/store';

const statusSchema = z.object({
  companyId: z.string().min(1),
  status: z.enum(['APPROVED', 'REJECTED', 'SUSPENDED']),
  reason: z.string().trim().min(2).max(300),
});

export async function POST(req: NextRequest) {
  try {
    assertJsonSameOrigin(req);
    const actor = assertSuperAdmin(getRequestActor(req));
    const body = statusSchema.parse(await req.json());
    const company = setCompanyStatus({
      ...body,
      actorUsername: actor.username,
    });
    return NextResponse.json({ company });
  } catch (err) {
    return jsonError(err);
  }
}
