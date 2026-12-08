import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z
    .string()
    .url('DATABASE_URL must be a valid PostgreSQL URL')
    .optional()
    .or(z.literal('')),
  GOOGLE_MAPS_API_KEY: z.string().optional().default(''),
  NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: z.string().optional().default(''),
  APP_TIMEZONE: z.string().default('Asia/Kolkata'),
});

export type AppEnv = z.infer<typeof envSchema>;

export function validateEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
}

export function requireDatabaseUrl(
  source: Record<string, string | undefined> = process.env,
): string {
  const env = validateEnv(source);
  if (!env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required for database operations');
  }
  return env.DATABASE_URL;
}
