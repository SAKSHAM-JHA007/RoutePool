import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assertJsonSameOrigin, jsonError } from '@/lib/api-response';
import { assertDriverActor, getRequestActor } from '@/lib/auth';
import { getDriverOverview, updateDriverTripProgress } from '@/lib/store';
import { hydrateStoreFromDb, withDbMutation } from '@/lib/store-db';

const driverActionSchema = z.object({
  tripId: z.string().min(1),
  action: z.enum([
    'START_TRIP',
    'RETURN_JOURNEY',
    'COMPLETE_TRIP',
    'BOARD_PASSENGER',
    'REPORT_DELAY',
  ]),
  passengerId: z.string().optional(),
  note: z.string().max(300).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const { driverId } = assertDriverActor(getRequestActor(req));
    await hydrateStoreFromDb();
    return NextResponse.json(getDriverOverview(driverId));
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertJsonSameOrigin(req);
    const { actor, driverId } = assertDriverActor(getRequestActor(req));
    const body = driverActionSchema.parse(await req.json());
    const trip = await withDbMutation(() =>
      updateDriverTripProgress({
        ...body,
        driverId,
        actorUsername: actor.username,
      }),
    );
    return NextResponse.json({ trip });
  } catch (err) {
    return jsonError(err);
  }
}
