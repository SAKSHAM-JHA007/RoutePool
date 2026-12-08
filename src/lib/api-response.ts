import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';

export function assertJsonSameOrigin(req: NextRequest): void {
  const origin = req.headers.get('origin');
  const host = req.headers.get('host');
  if (origin && host) {
    let originHost = '';
    try {
      originHost = new URL(origin).host;
    } catch {
      throw new Error('Forbidden: Invalid Origin header');
    }
    if (originHost !== host) {
      throw new Error('Forbidden: Cross-origin request blocked');
    }
  }

  const contentType = req.headers.get('content-type') ?? '';
  if (req.method !== 'DELETE' && !contentType.toLowerCase().includes('application/json')) {
    throw new Error('Unsupported Media Type: Expected application/json');
  }
}

export function jsonError(err: unknown) {
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') },
      { status: 400 },
    );
  }
  const message = err instanceof Error ? err.message : 'Request failed';
  if (message.startsWith('Unauthorized')) {
    return NextResponse.json({ error: message }, { status: 401 });
  }
  if (message.startsWith('Forbidden')) {
    return NextResponse.json({ error: message }, { status: 403 });
  }
  if (message.startsWith('Unsupported Media Type')) {
    return NextResponse.json({ error: message }, { status: 415 });
  }
  if (message.includes('not found')) {
    return NextResponse.json({ error: message }, { status: 404 });
  }
  return NextResponse.json({ error: message }, { status: 400 });
}
