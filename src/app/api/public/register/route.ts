import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assertJsonSameOrigin, jsonError } from '@/lib/api-response';
import { registerPendingCompany } from '@/lib/store';
import { withDbMutation } from '@/lib/store-db';

const registerSchema = z.object({
  legalName: z.string().trim().min(3).max(160),
  tradeName: z.string().trim().min(2).max(160),
  gstin: z
    .string()
    .trim()
    .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, 'Invalid GSTIN format')
    .optional()
    .or(z.literal('')),
  contactEmail: z.string().trim().email(),
  contactPhone: z
    .string()
    .trim()
    .regex(/^\+?[0-9\-\s]{8,18}$/, 'Invalid contact phone number'),
});

export async function POST(req: NextRequest) {
  try {
    assertJsonSameOrigin(req);
    const body = registerSchema.parse(await req.json());
    const company = await withDbMutation(() => registerPendingCompany(body));
    return NextResponse.json({ company }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
