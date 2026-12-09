import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assertJsonSameOrigin, jsonError } from '@/lib/api-response';
import { assertCompanyActor, getRequestActor } from '@/lib/auth';
import { createCompanyHub } from '@/lib/store';
import { withDbMutation } from '@/lib/store-db';

const hubSchema = z.object({
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().min(4).max(300),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  supervisorName: z.string().trim().max(120).optional(),
  supervisorPhone: z.string().trim().max(24).optional(),
});

export async function POST(req: NextRequest) {
  try {
    assertJsonSameOrigin(req);
    const { actor, companyId } = assertCompanyActor(getRequestActor(req));
    const body = hubSchema.parse(await req.json());
    const hub = await withDbMutation(() =>
      createCompanyHub({
        ...body,
        companyId,
        actorUsername: actor.username,
      }),
    );
    return NextResponse.json({ hub }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
