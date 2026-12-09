import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assertJsonSameOrigin, jsonError } from '@/lib/api-response';
import { assertSuperAdmin, getRequestActor } from '@/lib/auth';
import { assignFleetToTrip, decideProposal } from '@/lib/store';
import { withDbMutation } from '@/lib/store-db';

const tripActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.enum(['APPROVE', 'REJECT', 'CANCEL']),
    tripId: z.string().min(1),
  }),
  z.object({
    action: z.literal('ASSIGN_FLEET'),
    tripId: z.string().min(1),
    vehicleId: z.string().min(1),
    driverId: z.string().min(1),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    assertJsonSameOrigin(req);
    const actor = assertSuperAdmin(getRequestActor(req));
    const body = tripActionSchema.parse(await req.json());
    if (body.action === 'ASSIGN_FLEET') {
      const trip = await withDbMutation(() =>
        assignFleetToTrip({
          tripId: body.tripId,
          vehicleId: body.vehicleId,
          driverId: body.driverId,
          actorUsername: actor.username,
        }),
      );
      return NextResponse.json({ trip });
    }
    const trip = await withDbMutation(() =>
      decideProposal({
        tripId: body.tripId,
        decision: body.action,
        actorUsername: actor.username,
      }),
    );
    return NextResponse.json({ trip });
  } catch (err) {
    return jsonError(err);
  }
}
