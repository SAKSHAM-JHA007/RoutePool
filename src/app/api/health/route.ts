import { NextResponse } from 'next/server';
import { validateEnv } from '@/lib/env';

export async function GET() {
  const env = validateEnv();
  return NextResponse.json({
    status: 'ok',
    service: 'routepool',
    timezone: env.APP_TIMEZONE,
    databaseConfigured: Boolean(env.DATABASE_URL),
    mapsConfigured: Boolean(env.GOOGLE_MAPS_API_KEY),
    timestamp: new Date().toISOString(),
  });
}
