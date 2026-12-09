import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assertJsonSameOrigin, jsonError } from '@/lib/api-response';
import { assertSuperAdmin, getRequestActor } from '@/lib/auth';
import { DEMO_ACCOUNTS, DEMO_ACTOR_COOKIE } from '@/lib/demo-accounts';
import { resetDemoState } from '@/lib/store';
import { withDbMutation } from '@/lib/store-db';

const switchSchema = z.object({
  username: z.enum([
    'admin1',
    'company1',
    'company2',
    'company3',
    'rpdrivr1',
    'rpdrivr2',
    'delb1',
    'delb2',
    'delb3',
  ]),
});

export async function GET(req: NextRequest) {
  return NextResponse.json({
    actor: getRequestActor(req),
    accounts: DEMO_ACCOUNTS,
  });
}

export async function POST(req: NextRequest) {
  try {
    if (process.env.NODE_ENV === 'production') {
      return NextResponse.json(
        { error: 'Forbidden: Demo switcher disabled in production' },
        { status: 403 },
      );
    }
    assertJsonSameOrigin(req);
    const body = switchSchema.parse(await req.json());
    const account = DEMO_ACCOUNTS.find((a) => a.username === body.username)!;
    const res = NextResponse.json({ actor: account });
    res.cookies.set(DEMO_ACTOR_COOKIE, account.username, {
      path: '/',
      sameSite: 'lax',
      httpOnly: true,
    });
    return res;
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    if (process.env.NODE_ENV === 'production') {
      return NextResponse.json(
        { error: 'Forbidden: Demo reset disabled in production' },
        { status: 403 },
      );
    }
    assertJsonSameOrigin(req);
    assertSuperAdmin(getRequestActor(req));
    await withDbMutation(() => resetDemoState());
    return NextResponse.json({ status: 'reset' });
  } catch (err) {
    return jsonError(err);
  }
}
