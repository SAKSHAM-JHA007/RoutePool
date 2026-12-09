import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assertJsonSameOrigin, jsonError } from '@/lib/api-response';
import { assertCompanyActor, getRequestActor } from '@/lib/auth';
import { submitBaselineCost } from '@/lib/store';
import { withDbMutation } from '@/lib/store-db';

const baselineSchema = z.object({
  zoneId: z.string().nullable().optional(),
  periodLabel: z.string().trim().min(2).max(40),
  costPerPassengerInr: z.number().min(1).max(10000),
  source: z.enum(['INVOICE', 'CONTRACT', 'DECLARATION']),
  supportingDocRef: z.string().trim().max(160).optional(),
});

export async function POST(req: NextRequest) {
  try {
    assertJsonSameOrigin(req);
    const { actor, companyId } = assertCompanyActor(getRequestActor(req));
    const body = baselineSchema.parse(await req.json());
    const record = await withDbMutation(() =>
      submitBaselineCost({
        companyId,
        zoneId: body.zoneId ?? null,
        periodLabel: body.periodLabel,
        costPerPassengerPaise: Math.round(body.costPerPassengerInr * 100),
        costPerTripPaise: null,
        source: body.source,
        supportingDocRef: body.supportingDocRef ?? null,
        actorUsername: actor.username,
      }),
    );
    return NextResponse.json({ baseline: record }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
