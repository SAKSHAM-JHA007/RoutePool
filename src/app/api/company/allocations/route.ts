import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assertJsonSameOrigin, jsonError } from '@/lib/api-response';
import { assertCompanyActor, getRequestActor } from '@/lib/auth';
import { addPassengerToAllocation, respondToAllocation } from '@/lib/store';
import { withDbMutation } from '@/lib/store-db';

const allocSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('DECIDE'),
    allocationId: z.string().min(1),
    action: z.enum(['CONFIRM', 'REJECT', 'REDUCE']),
    newPassengerCount: z.number().int().min(1).max(50).optional(),
    reason: z.string().max(300).optional(),
  }),
  z.object({
    type: z.literal('ADD_PASSENGER'),
    allocationId: z.string().min(1),
    riderCode: z.string().trim().min(2).max(32),
    firstName: z.string().trim().min(1).max(80),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9\-\s]{8,18}$/, 'Invalid phone number'),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    assertJsonSameOrigin(req);
    const { actor, companyId } = assertCompanyActor(getRequestActor(req));
    const body = allocSchema.parse(await req.json());
    if (body.type === 'ADD_PASSENGER') {
      const passenger = await withDbMutation(() =>
        addPassengerToAllocation({
          companyId,
          allocationId: body.allocationId,
          riderCode: body.riderCode,
          firstName: body.firstName,
          phone: body.phone,
          actorUsername: actor.username,
        }),
      );
      return NextResponse.json({ passenger }, { status: 201 });
    }
    const res = await withDbMutation(() =>
      respondToAllocation({
        companyId,
        allocationId: body.allocationId,
        action: body.action,
        newPassengerCount: body.newPassengerCount,
        reason: body.reason,
        actorUsername: actor.username,
      }),
    );
    return NextResponse.json(res);
  } catch (err) {
    return jsonError(err);
  }
}
