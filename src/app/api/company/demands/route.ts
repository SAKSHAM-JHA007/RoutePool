import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assertJsonSameOrigin, jsonError } from '@/lib/api-response';
import { assertCompanyActor, getRequestActor } from '@/lib/auth';
import { createCompanyDemand, updateOrCancelCompanyDemand } from '@/lib/store';
import { withDbMutation } from '@/lib/store-db';
import { istDateAndTimeToUtcIso } from '@/lib/time';

const createDemandSchema = z.object({
  hubId: z.string().min(1),
  zoneId: z.string().min(1),
  shiftDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  passengerCount: z.number().int().min(1).max(50),
  twoWheelerCount: z.number().int().min(0).max(20).default(0),
  earliestPickupIst: z.string().regex(/^\d{2}:\d{2}$/),
  preferredPickupIst: z.string().regex(/^\d{2}:\d{2}$/),
  latestPickupIst: z.string().regex(/^\d{2}:\d{2}$/),
  returnEarliestIst: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional()
    .or(z.literal('')),
  returnLatestIst: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional()
    .or(z.literal('')),
  notes: z.string().max(300).optional(),
});

const patchDemandSchema = z.object({
  demandId: z.string().min(1),
  action: z.enum(['EDIT', 'CANCEL']),
  passengerCount: z.number().int().min(1).max(50).optional(),
  notes: z.string().max(300).optional(),
});

export async function POST(req: NextRequest) {
  try {
    assertJsonSameOrigin(req);
    const { actor, companyId } = assertCompanyActor(getRequestActor(req));
    const body = createDemandSchema.parse(await req.json());
    const hasRetStart = Boolean(body.returnEarliestIst);
    const hasRetEnd = Boolean(body.returnLatestIst);
    if (hasRetStart !== hasRetEnd) {
      throw new Error('Both return earliest and return latest times must be provided together');
    }

    const demand = await withDbMutation(() =>
      createCompanyDemand({
        companyId,
        hubId: body.hubId,
        zoneId: body.zoneId,
        shiftDate: body.shiftDate,
        passengerCount: body.passengerCount,
        twoWheelerCount: body.twoWheelerCount,
        earliestPickupUtc: istDateAndTimeToUtcIso(body.shiftDate, body.earliestPickupIst),
        preferredPickupUtc: istDateAndTimeToUtcIso(body.shiftDate, body.preferredPickupIst),
        latestPickupUtc: istDateAndTimeToUtcIso(body.shiftDate, body.latestPickupIst),
        returnEarliestUtc: body.returnEarliestIst
          ? istDateAndTimeToUtcIso(body.shiftDate, body.returnEarliestIst)
          : null,
        returnLatestUtc: body.returnLatestIst
          ? istDateAndTimeToUtcIso(body.shiftDate, body.returnLatestIst)
          : null,
        notes: body.notes ?? null,
        actorUsername: actor.username,
      }),
    );
    return NextResponse.json({ demand }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    assertJsonSameOrigin(req);
    const { actor, companyId } = assertCompanyActor(getRequestActor(req));
    const body = patchDemandSchema.parse(await req.json());
    const demand = await withDbMutation(() =>
      updateOrCancelCompanyDemand({
        companyId,
        demandId: body.demandId,
        action: body.action,
        passengerCount: body.passengerCount,
        notes: body.notes,
        actorUsername: actor.username,
      }),
    );
    return NextResponse.json({ demand });
  } catch (err) {
    return jsonError(err);
  }
}
