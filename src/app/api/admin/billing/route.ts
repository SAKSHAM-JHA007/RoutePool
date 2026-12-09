import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assertJsonSameOrigin, jsonError } from '@/lib/api-response';
import { assertSuperAdmin, getRequestActor } from '@/lib/auth';
import {
  generateInvoice,
  recordInvoicePayment,
  updateOutboxStatus,
  verifyBaselineCost,
} from '@/lib/store';
import { withDbMutation } from '@/lib/store-db';

const billingSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('GENERATE_INVOICE'),
    companyId: z.string().min(1),
  }),
  z.object({
    action: z.literal('RECORD_PAYMENT'),
    invoiceId: z.string().min(1),
    amountPaise: z.number().int().positive(),
    reference: z.string().trim().min(2).max(120),
  }),
  z.object({
    action: z.literal('VERIFY_BASELINE'),
    baselineId: z.string().min(1),
    verified: z.boolean(),
  }),
  z.object({
    action: z.literal('OUTBOX'),
    outboxId: z.string().min(1),
    outboxAction: z.enum(['MARK_SENT', 'RETRY', 'DEAD_LETTER']),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    assertJsonSameOrigin(req);
    const actor = assertSuperAdmin(getRequestActor(req));
    const body = billingSchema.parse(await req.json());
    if (body.action === 'GENERATE_INVOICE') {
      const invoice = await withDbMutation(() =>
        generateInvoice({ companyId: body.companyId, actorUsername: actor.username }),
      );
      return NextResponse.json({ invoice }, { status: 201 });
    }
    if (body.action === 'RECORD_PAYMENT') {
      const result = await withDbMutation(() =>
        recordInvoicePayment({
          invoiceId: body.invoiceId,
          amountPaise: body.amountPaise,
          reference: body.reference,
          actorUsername: actor.username,
        }),
      );
      return NextResponse.json(result);
    }
    if (body.action === 'VERIFY_BASELINE') {
      const baseline = await withDbMutation(() =>
        verifyBaselineCost({
          baselineId: body.baselineId,
          verified: body.verified,
          actorUsername: actor.username,
        }),
      );
      return NextResponse.json({ baseline });
    }
    const event = await withDbMutation(() =>
      updateOutboxStatus({
        outboxId: body.outboxId,
        action: body.outboxAction,
        actorUsername: actor.username,
      }),
    );
    return NextResponse.json({ event });
  } catch (err) {
    return jsonError(err);
  }
}
