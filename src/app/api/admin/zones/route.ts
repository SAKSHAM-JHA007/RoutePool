import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assertJsonSameOrigin, jsonError } from '@/lib/api-response';
import { assertSuperAdmin, getRequestActor } from '@/lib/auth';
import { createDeliveryZone } from '@/lib/store';
import { withDbMutation } from '@/lib/store-db';

const zoneSchema = z.object({
  code: z.string().trim().min(3).max(32),
  name: z.string().trim().min(3).max(120),
  centroidLat: z.number().min(-90).max(90),
  centroidLng: z.number().min(-180).max(180),
  radiusKm: z.number().positive().max(25),
  adjacentZoneCodes: z.array(z.string()).default([]),
});

export async function POST(req: NextRequest) {
  try {
    assertJsonSameOrigin(req);
    const actor = assertSuperAdmin(getRequestActor(req));
    const body = zoneSchema.parse(await req.json());
    const zone = await withDbMutation(() =>
      createDeliveryZone({ ...body, actorUsername: actor.username }),
    );
    return NextResponse.json({ zone }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
