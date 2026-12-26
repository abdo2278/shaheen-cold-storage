/**
 * The health report (plan section 7.21 and 3.8).
 *
 * What it is for: the one page that answers "is the machine working?" without a
 * login, from a phone, at 07:00. No secrets, no row counts, nothing an attacker
 * can use.
 *
 * The backup block answers the question the owner actually asks: is last night's
 * copy there, is it recent, is there a second copy somewhere else, and did the
 * last restore drill pass? `warnings` carries the answer as short tokens, so a
 * monitor can watch it and the backup screen can show it without parsing
 * sentences. A backup that stopped happening is not an error the API can fix, so
 * it does not turn /health into a 503: the database is up, and the copy is a
 * separate promise that is reported separately.
 *
 * The PDF renderer is still honest about not existing yet: it reports
 * "not_configured" rather than a green tick that means nothing.
 */
import { readFileSync } from 'node:fs'
import { checkDatabase } from '../../db/pool.js'
import { schemaState, type SchemaState } from '../../db/schema.js'
import { integrity as ledgerIntegrity } from '../movements/service.js'
import { state as backupState } from '../backups/service.js'

function readVersion(): string {
  if (process.env.APP_VERSION !== undefined && process.env.APP_VERSION.length > 0) {
    return process.env.APP_VERSION
  }

  try {
    // src/modules/health/ and dist/modules/health/ are both three levels below
    // the project root, so this path works in development and after a build.
    const raw = readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')
    const parsed = JSON.parse(raw) as { version?: string }
    return parsed.version ?? 'unknown'
  } catch {
    return 'unknown'
  }
}

export type HealthReport = {
  status: 'ok' | 'error'
  version: string
  db: 'up' | 'down'
  dbLatencyMs: number | null
  /** Hours since the newest finished copy. Kept for the monitors already reading it. */
  backupAgeHours: number | null
  backup: {
    state: 'ok' | 'stale' | 'missing' | 'failing'
    ageHours: number | null
    diskFreeBytes: number | null
    copy: 'ok' | 'stale' | 'missing' | 'failed' | 'not_configured'
    copyAgeHours: number | null
    copySameDisk: boolean | null
    check: { status: 'running' | 'passed' | 'failed'; at: string; ageDays: number } | null
  }
  /** Short tokens: backup_missing, backup_stale, backup_failed, copy_missing,
   *  copy_stale, copy_failed, copy_same_disk, check_missing, check_failed,
   *  check_stale, disk_low, schema_behind. Empty when everything the machine can
   *  promise is in place. */
  warnings: string[]
  /**
   * Whether the database has the migrations this build ships.
   *
   * `behind` means writes fail with a dead end while reads work - exactly the
   * shape of the 2026-12-26 report - so the page says which migration is missing
   * instead of leaving the operator to find it in the log. `unknown` means the
   * register could not be read (a machine that has not run npm run db:grants).
   */
  schema: { state: SchemaState['state']; latest: string; appliedLatest: string | null }
  pdfWorker: string
  fontCheck: string
  versions: { node: string; postgres: string | null }
  uptimeSeconds: number
  /**
   * Plan section 5.8: the balance-versus-ledger check, on the health page.
   * 0 is healthy, null means the check could not run. Anything else is a bug
   * worth waking up for, so it turns the page red.
   */
  ledgerMismatchBatches: number | null
}

export async function buildHealthReport(): Promise<HealthReport> {
  const db = await checkDatabase()

  // A failure here must not take the whole health page down: "the check did not
  // run" is itself information, and null says exactly that.
  let ledgerMismatchBatches: number | null = null
  if (db.ok) {
    try {
      const integrity = await ledgerIntegrity()
      ledgerMismatchBatches = integrity.mismatchedBatches
    } catch {
      ledgerMismatchBatches = null
    }
  }

  // The copies. A read that cannot run is reported as unknown rather than as a
  // green tick, and it does not take the page down with it.
  let copies: Awaited<ReturnType<typeof backupState>> | null = null
  if (db.ok) {
    try {
      copies = await backupState()
    } catch {
      copies = null
    }
  }

  const checkAgeDays =
    copies?.check === null || copies?.check === undefined
      ? null
      : Math.floor((Date.now() - new Date(copies.check.startedAt).getTime()) / 86_400_000)

  // The migration register. A read that fails reports `unknown`, never `current`.
  const schema = db.ok ? await schemaState() : { state: 'unknown' as const, latest: '', appliedLatest: null }

  const warnings = [...(copies?.warnings ?? [])]
  if (schema.state === 'behind') warnings.push('schema_behind')

  return {
    status: db.ok && ledgerMismatchBatches === 0 && schema.state !== 'behind' ? 'ok' : 'error',
    version: readVersion(),
    db: db.ok ? 'up' : 'down',
    dbLatencyMs: db.latencyMs,
    backupAgeHours: copies?.ageHours ?? null,
    backup: {
      state: copies?.state ?? 'missing',
      ageHours: copies?.ageHours ?? null,
      diskFreeBytes: copies?.diskFreeBytes ?? null,
      copy: copies?.copy.state ?? 'not_configured',
      copyAgeHours: copies?.copy.ageHours ?? null,
      copySameDisk: copies?.copy.sameDevice ?? null,
      check:
        copies?.check === null || copies?.check === undefined
          ? null
          : { status: copies.check.status, at: copies.check.startedAt, ageDays: checkAgeDays ?? 0 },
    },
    warnings,
    schema: { state: schema.state, latest: schema.latest, appliedLatest: schema.appliedLatest },
    // Phase 3 starts the PDF worker; Phase 5 adds the Arabic font self-check.
    pdfWorker: 'not_configured',
    fontCheck: 'not_configured',
    ledgerMismatchBatches,
    versions: {
      node: process.version,
      // "PostgreSQL 17.12 on x86_64-..." -> "PostgreSQL 17.12"
      postgres: db.version === null ? null : db.version.split(' ').slice(0, 2).join(' '),
    },
    uptimeSeconds: Math.round(process.uptime()),
  }
}
