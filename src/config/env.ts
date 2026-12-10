/**
 * Environment parsing (plan section 3.3: config/ holds env parsing with zod).
 *
 * This is the only file that reads process.env. It validates everything once at
 * startup and hands the rest of the code a typed object. A missing or malformed
 * variable stops the process with a message naming it, instead of failing later
 * in the middle of a request.
 */
import { existsSync } from 'node:fs'
import { z } from 'zod'

// Local development convenience: if a .env file sits next to package.json, load
// it. In production the variables come from the Windows service environment
// (plan section 6.8), so this is a no-op there.
if (existsSync('.env')) {
  process.loadEnvFile('.env')
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

  // The API listens on 127.0.0.1 only; Caddy terminates HTTPS in front of it
  // (plan section 3.8).
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  // The API connects as shaheen_app, which cannot update or delete the ledger
  // (plan section 5.9). Migrations use DATABASE_OWNER_URL.
  DATABASE_URL: z.string().min(1),
  DATABASE_OWNER_URL: z.string().min(1).optional(),

  // HS256 needs a 32-byte key (plan section 4.7).
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),

  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),

  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),

  // Plan section 6.8: login is limited to 5 attempts per 15 minutes per
  // username+IP. The window is fixed; the count is a variable so the test suite
  // can raise it for the tests that are not about rate limiting.
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(5),
  // The shop floor shares one line, so these are set to catch automation rather
  // than to punish a shared IP: a person changes a password a few times a year,
  // and a real client refreshes roughly four times an hour per device.
  CHANGE_PASSWORD_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
  REFRESH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(60),

  // The refresh cookie is Secure only when the connection is HTTPS. Caddy
  // provides HTTPS in production; local development over http needs this off or
  // the browser never sends the cookie back.
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),

  // Where permit scans and generated permits are written (plan section 5.6 keeps
  // the bytes on disk and the metadata in the database). Relative paths are
  // resolved against the working directory, which on the workshop PC is the
  // service's folder.
  UPLOAD_DIR: z.string().min(1).default('var/uploads'),

  // Where the nightly and on-demand database copies are written, and the hour
  // (local, 0-23) the nightly one is taken. Both live outside the repository:
  // var/ is ignored by git, so a copy is never committed by accident.
  BACKUP_DIR: z.string().min(1).default('var/backups'),
  BACKUP_HOUR: z.coerce.number().int().min(0).max(23).default(2),

  // The second location every copy is also written to: a USB drive or a folder on
  // another machine (\\NAS\backups, Z:\shaheen-backups). Unset means the copies
  // live only beside the database, which survives a bad query and not a dead
  // disk; the health report says so rather than pretending otherwise.
  BACKUP_COPY_DIR: z.string().min(1).optional(),
  // A copy older than this turns the health report's backup warning on. 36 hours
  // leaves room for one missed night before anyone is told.
  BACKUP_MAX_AGE_HOURS: z.coerce.number().int().min(1).max(720).default(36),
  // A restore drill older than this is reported as overdue. A week is long enough
  // that the drill is not a chore and short enough that a broken restore is found
  // before it is needed.
  BACKUP_CHECK_MAX_AGE_DAYS: z.coerce.number().int().min(1).max(365).default(7),
  // The run refuses to start when the disk has less than this free, or less than
  // three times the last copy, whichever is larger: a dump that fills the disk
  // takes the database down with it.
  BACKUP_MIN_FREE_MB: z.coerce.number().int().min(0).max(1_000_000).default(512),

  // The pg_dump to run. It must be the same major version as the server or newer,
  // and the service says so plainly when it is not.
  PG_DUMP_PATH: z.string().min(1).default('pg_dump'),
  // The psql that loads a copy back. Unset means "next to pg_dump", which is how
  // both are installed on the workshop machine.
  PSQL_PATH: z.string().min(1).optional(),
  // The connection a restore drill uses to create and drop its scratch database.
  // It has to be a role with CREATEDB; the owner role is the one, once it is
  // granted. Unset means DATABASE_OWNER_URL.
  RESTORE_ADMIN_URL: z.string().min(1).optional(),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  const problems = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('\n')
  throw new Error(`Invalid environment configuration:\n${problems}`)
}

const raw = parsed.data

export const env = {
  ...raw,
  isProduction: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  cookieSecure: raw.COOKIE_SECURE ? raw.COOKIE_SECURE === 'true' : raw.NODE_ENV === 'production',
}

export type Env = typeof env
