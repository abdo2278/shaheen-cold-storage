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

  // The key the printed pages' QR codes are signed with (src/lib/print-token.ts).
  // A second key on purpose: a code that leaves the building should not be signed
  // with the key that keeps people signed in. Unset means JWT_SECRET, which is
  // what an installation made before this variable existed does, so an upgrade
  // changes nothing until the value is filled in.
  PRINT_TOKEN_SECRET: z.string().min(32, 'PRINT_TOKEN_SECRET must be at least 32 characters').optional(),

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

/**
 * The values `.env.example` ships.
 *
 * That file is in a public repository, so these are not secrets: every
 * installation that starts on them shares one session key, one QR signing key
 * and one database password. A laptop may use them. The workshop machine may
 * not, and the guard below is what says so instead of letting it happen quietly.
 * The test in src/test/unit/env.test.ts fails if the file and these values drift
 * apart, so the guard cannot stop guarding what the file actually ships.
 */
export const EXAMPLE_JWT_SECRET = 'change-me-this-is-only-a-development-secret-value'
export const EXAMPLE_PRINT_TOKEN_SECRET = 'change-me-too-this-is-only-a-development-print-key'
export const EXAMPLE_DB_PASSWORDS = ['app_dev_pw', 'owner_dev_pw'] as const

/**
 * The schema, plus the rule that production may not run on published values.
 *
 * Development and test are untouched: the local install the README describes
 * still starts by copying the example and changing nothing.
 */
const guarded = envSchema.superRefine((value, ctx) => {
  if (value.NODE_ENV !== 'production') return

  if (value.JWT_SECRET === EXAMPLE_JWT_SECRET) {
    ctx.addIssue({
      code: 'custom',
      path: ['JWT_SECRET'],
      message:
        'this is the example secret from .env.example, which is published with the repository; generate this installation its own (README, "Give the installation its own secrets")',
    })
  }

  if (value.PRINT_TOKEN_SECRET === EXAMPLE_PRINT_TOKEN_SECRET) {
    ctx.addIssue({
      code: 'custom',
      path: ['PRINT_TOKEN_SECRET'],
      message:
        'this is the example print key from .env.example, which is published with the repository; generate this installation its own (README, "Give the installation its own secrets")',
    })
  }

  const urls: Array<[string, string | undefined]> = [
    ['DATABASE_URL', value.DATABASE_URL],
    ['DATABASE_OWNER_URL', value.DATABASE_OWNER_URL],
  ]
  for (const [name, url] of urls) {
    if (url === undefined) continue
    const example = EXAMPLE_DB_PASSWORDS.find((password) => url.includes(`:${password}@`))
    if (example === undefined) continue
    ctx.addIssue({
      code: 'custom',
      path: [name],
      message: `this connection string uses the example password ${example} from .env.example, which is published with the repository; give the role its own password (README, "Give the installation its own secrets")`,
    })
  }
})

export type Env = z.infer<typeof envSchema> & {
  isProduction: boolean
  isTest: boolean
  /** Secure only when the connection is HTTPS (or COOKIE_SECURE says so). */
  cookieSecure: boolean
  /** The QR signing key: PRINT_TOKEN_SECRET when set, JWT_SECRET when not. */
  printTokenSecret: string
}

/**
 * The one warning a production start gets when the QR signing key is still the
 * session key.
 *
 * PRINT_TOKEN_SECRET is optional so an installation made before it existed keeps
 * working after an upgrade: refusing to start without it would brick a working
 * workshop until somebody edited the service environment. The cost of leaving it
 * empty is real but quiet, though: one key then signs the sessions and the paper
 * that leaves the building, so it is said out loud once, at startup, naming the
 * variable and where the README says how to generate one.
 */
export function printKeyWarning(source: NodeJS.ProcessEnv): string | null {
  if (source.NODE_ENV !== 'production') return null
  const own = source.PRINT_TOKEN_SECRET
  if (own !== undefined && own !== '') return null
  return (
    'PRINT_TOKEN_SECRET is not set, so the QR codes on printed pages are signed with JWT_SECRET: ' +
    'one key signs sessions and the paper that leaves the building. Generate a second key ' +
    '(README, "Give the installation its own secrets") and set PRINT_TOKEN_SECRET to it.'
  )
}

/**
 * Reads and checks one environment.
 *
 * Exported so a test can parse a hypothetical one (a production environment
 * built out of the example file, for instance) without touching process.env or
 * starting a second process.
 */
export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const parsed = guarded.safeParse(source)

if (!parsed.success) {
  const problems = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('\n')
  throw new Error(`Invalid environment configuration:\n${problems}`)
}

const raw = parsed.data

return {
  ...raw,
  isProduction: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  cookieSecure: raw.COOKIE_SECURE ? raw.COOKIE_SECURE === 'true' : raw.NODE_ENV === 'production',
  printTokenSecret: raw.PRINT_TOKEN_SECRET ?? raw.JWT_SECRET,
}
}

export const env: Env = parseEnv(process.env)
