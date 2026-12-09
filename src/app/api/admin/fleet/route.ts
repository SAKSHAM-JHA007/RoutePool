import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assertJsonSameOrigin, jsonError } from '@/lib/api-response';
import { assertSuperAdmin, getRequestActor } from '@/lib/auth';
import { addFleetVehicle } from '@/lib/store';
import { withDbMutation } from '@/lib/store-db';

const vehicleSchema = z.object({
  vehicleTypeId: z.string().min(1),
  regNumber: z.string().trim().min(4).max(24),
  insuranceExpiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  permitExpiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function POST(req: NextRequest) {
  try {
    assertJsonSameOrigin(req);
    const actor = assertSuperAdmin(getRequestActor(req));
    const body = vehicleSchema.parse(await req.json());
    const vehicle = await withDbMutation(() =>
      addFleetVehicle({ ...body, actorUsername: actor.username }),
    );
    return NextResponse.json({ vehicle }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
