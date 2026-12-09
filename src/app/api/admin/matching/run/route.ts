import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assertJsonSameOrigin, jsonError } from '@/lib/api-response';
import { assertSuperAdmin, getRequestActor } from '@/lib/auth';
import { executeMatchingEngine } from '@/lib/store';
import { withDbMutation } from '@/lib/store-db';

const matchRunSchema = z
  .object({
    minPickupOverlapMins: z.number().int().min(5).max(120).optional(),
    maxHubDistanceKm: z.number().positive().max(25).optional(),
    maxDetourPercent: z.number().min(0).max(100).optional(),
    maxDetourMins: z.number().int().min(5).max(120).optional(),
  })
  .optional();

export async function POST(req: NextRequest) {
  try {
    assertJsonSameOrigin(req);
    const actor = assertSuperAdmin(getRequestActor(req));
    const raw = await req.json().catch(() => ({}));
    const settingsOverride = matchRunSchema.parse(raw);
    const result = await withDbMutation(() =>
      executeMatchingEngine(actor.username, settingsOverride),
    );
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err);
  }
}
