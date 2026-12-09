import { NextResponse } from 'next/server';
import { validateEnv } from '@/lib/env';
import { pingDatabase } from '@/lib/store-db';

export async function GET() {
  const env = validateEnv();
  const databaseConnected = env.DATABASE_URL ? await pingDatabase() : false;
  return NextResponse.json({
    status: 'ok',
    service: 'routepool',
    timezone: env.APP_TIMEZONE,
    databaseConfigured: Boolean(env.DATABASE_URL),
    databaseConnected,
    mapsConfigured: Boolean(env.GOOGLE_MAPS_API_KEY),
    timestamp: new Date().toISOString(),
  });
}
