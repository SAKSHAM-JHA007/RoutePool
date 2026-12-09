import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assertJsonSameOrigin, jsonError } from '@/lib/api-response';
import { previewPublicCorridor } from '@/lib/store';
import { hydrateStoreFromDb } from '@/lib/store-db';

const previewSchema = z.object({
  hub: z.string().min(2).max(160),
  zone: z.string().min(2).max(160),
});

export async function POST(req: NextRequest) {
  try {
    assertJsonSameOrigin(req);
    const body = previewSchema.parse(await req.json());
    await hydrateStoreFromDb();
    return NextResponse.json(previewPublicCorridor(body.hub, body.zone));
  } catch (err) {
    return jsonError(err);
  }
}
