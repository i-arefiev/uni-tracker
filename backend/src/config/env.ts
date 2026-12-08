import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false', '1', '0', 'yes', 'no'])
  .transform((v) => v === 'true' || v === '1' || v === 'yes');

/** Treats an empty string (e.g. `KEY=` in compose) as "not set". */
const optionalString = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  DATABASE_URL: z.string().url(),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long'),
  JWT_EXPIRES_IN: z
    .string()
    .regex(/^\d+[smhd]$/, 'JWT_EXPIRES_IN must look like 30m, 12h or 7d')
    .default('7d'),
  COOKIE_SECURE: booleanString.default(false),
  ALLOW_REGISTRATION: booleanString.default(true),
  /** Requests per minute allowed on login/register per IP. */
  AUTH_RATE_LIMIT: z.coerce.number().int().min(1).default(20),

  MAX_FILE_SIZE_MB: z.coerce.number().positive().max(1024).default(25),
  /** Maximum number of files accepted in a single upload request. */
  MAX_FILES_PER_REQUEST: z.coerce.number().int().min(1).max(50).default(10),
  UPLOAD_DIR: z.string().default('./uploads'),

  /**
   * Key for encrypting secrets at rest (Telegram bot tokens). When unset, a key is
   * derived from JWT_SECRET — rotating JWT_SECRET then requires re-entering tokens.
   */
  ENCRYPTION_KEY: optionalString(
    z.string().min(32, 'ENCRYPTION_KEY must be at least 32 characters long'),
  ),

  /** Run the reminder scheduler inside this process. */
  NOTIFICATIONS_CRON_ENABLED: booleanString.default(true),
  /** Cron expression for the reminder check (default: every hour at minute 5). */
  NOTIFICATIONS_CRON: z.string().default('5 * * * *'),
  /** Local hour (0–23, in each user's timezone) from which daily reminders are sent. */
  NOTIFY_HOUR: z.coerce.number().int().min(0).max(23).default(9),
  TELEGRAM_API_URL: z.url().default('https://api.telegram.org'),
  /** Public URL of this instance, used for links in notifications (optional). */
  APP_URL: optionalString(z.url()),

  /** Optional comma-separated list of origins allowed for CORS (not needed behind Nginx). */
  CORS_ORIGIN: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}

/** Converts a duration like "7d" to seconds (used for cookie maxAge). */
export function durationToSeconds(duration: string): number {
  const match = /^(\d+)([smhd])$/.exec(duration);
  if (!match) throw new Error(`Invalid duration: ${duration}`);
  const value = Number(match[1]);
  const unit = match[2] as 's' | 'm' | 'h' | 'd';
  const multipliers = { s: 1, m: 60, h: 3600, d: 86400 } as const;
  return value * multipliers[unit];
}
