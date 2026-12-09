import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEMO_ACCOUNTS, resolveDemoAccount } from '@/lib/demo-accounts';
import { requireDatabaseUrl, validateEnv } from '@/lib/env';
import { createSeedState } from '@/lib/seed-data';
import { getStateFilePath, readState } from '@/lib/store';
import { isDatabasePersistenceEnabled } from '@/lib/store-db';
import { isValidYmdDate, istDateAndTimeToUtcIso } from '@/lib/time';
import { toSafeCsvCell } from '@/lib/utils';

describe('Step 0 foundation & validation checks', () => {
  it('validates environment defaults when optional integrations are deferred', () => {
    const env = validateEnv({ NODE_ENV: 'test' });
    expect(env.APP_TIMEZONE).toBe('Asia/Kolkata');
    expect(env.GOOGLE_MAPS_API_KEY).toBe('');
  });

  it('rejects invalid DATABASE_URL and enforces requireDatabaseUrl', () => {
    expect(() => validateEnv({ DATABASE_URL: 'not-a-url' })).toThrow(
      'Invalid environment configuration',
    );
    expect(() => requireDatabaseUrl({ DATABASE_URL: '' })).toThrow('DATABASE_URL is required');
  });

  it('fails closed on missing/unknown demo actors and resolves valid actors', () => {
    const usernames = DEMO_ACCOUNTS.map((a) => a.username);
    expect(usernames).toEqual([
      'admin1',
      'company1',
      'company2',
      'company3',
      'rpdrivr1',
      'rpdrivr2',
      'delb1',
      'delb2',
      'delb3',
    ]);

    expect(resolveDemoAccount('company2')?.companyId).toBe('22222222-2222-4222-8222-222222222002');
    expect(resolveDemoAccount(undefined)).toBeNull();
    expect(resolveDemoAccount(null)).toBeNull();
    expect(resolveDemoAccount('unknown')).toBeNull();
  });

  it('rejects invalid calendar dates and neutralizes CSV formula injection', () => {
    expect(isValidYmdDate('2026-02-31')).toBe(false);
    expect(isValidYmdDate('9999-99-99')).toBe(false);
    expect(() => istDateAndTimeToUtcIso('2026-02-30', '06:30')).toThrow('Invalid IST date/time');
    expect(() => istDateAndTimeToUtcIso('2026-12-08', '24:00')).toThrow('Invalid IST date/time');

    expect(toSafeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(toSafeCsvCell('+SUM(A1)')).toBe('"\'+SUM(A1)"');
    expect(toSafeCsvCell('Bengaluru "ORR"')).toBe('"Bengaluru ""ORR"""');
  });

  it('ships SQL schema and demo seed matching all demo usernames', () => {
    const schemaSql = fs.readFileSync(path.resolve(process.cwd(), 'db/schema.sql'), 'utf8');
    const seedSql = fs.readFileSync(path.resolve(process.cwd(), 'db/seed.sql'), 'utf8');

    expect(schemaSql).toContain('CREATE TABLE companies');
    expect(schemaSql).toContain('CREATE TABLE drivers');
    expect(schemaSql).toContain('CREATE TABLE delivery_partners');
    expect(schemaSql).toContain('CREATE TABLE delivery_demands');
    expect(schemaSql).toContain('idx_trip_allocations_active_demand');

    for (const account of DEMO_ACCOUNTS) {
      expect(seedSql).toContain(`'${account.username}'`);
    }
  });

  it('seeds delivery partners, drivers, and companies and disables live DB during Vitest', () => {
    expect(isDatabasePersistenceEnabled()).toBe(false);
    const state = createSeedState();
    expect(state.companies.length).toBeGreaterThanOrEqual(3);
    expect(state.drivers.length).toBeGreaterThanOrEqual(2);
    expect(state.deliveryPartners.length).toBeGreaterThanOrEqual(3);
  });

  it('uses writable tmpdir state path when VERCEL runtime env is set', () => {
    const prevStateFile = process.env.ROUTEPOOL_STATE_FILE;
    const prevVercel = process.env.VERCEL;
    delete process.env.ROUTEPOOL_STATE_FILE;
    process.env.VERCEL = '1';
    try {
      const resolved = getStateFilePath();
      expect(resolved).toBe(path.join(os.tmpdir(), 'routepool-state.json'));
      const state = readState();
      expect(state.companies.length).toBeGreaterThan(0);
    } finally {
      if (prevStateFile !== undefined) process.env.ROUTEPOOL_STATE_FILE = prevStateFile;
      else delete process.env.ROUTEPOOL_STATE_FILE;
      if (prevVercel !== undefined) process.env.VERCEL = prevVercel;
      else delete process.env.VERCEL;
    }
  });
});
