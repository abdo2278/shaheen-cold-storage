/**
 * The health report (plan section 7.21 and 3.8).
 *
 * What it is for: the one page that answers "is the machine working?" without a
 * login, from a phone, at 07:00. No secrets, no row counts, nothing an attacker
 * can use.
 *
 * Two of the six fields are honest about not existing yet: there is no backup
 * task until Phase 7 and no PDF renderer until Phase 3, so they report
 * "not_configured" rather than a green tick that means nothing.
 */
import { readFileSync } from 'node:fs'
import { checkDatabase } from '../../db/pool.js'
import { integrity as ledgerIntegrity } from '../movements/service.js'
import { latestAgeHours } from '../backups/service.js'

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
  backupAgeHours: number | null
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

  // The age of the newest finished copy. A check that cannot run is null, the
  // same as "no copy has ever been taken", which is what it is.
  let backupAge: number | null = null
  if (db.ok) {
    try {
      backupAge = await latestAgeHours()
    } catch {
      backupAge = null
    }
  }

  return {
    status: db.ok && ledgerMismatchBatches === 0 ? 'ok' : 'error',
    version: readVersion(),
    db: db.ok ? 'up' : 'down',
    dbLatencyMs: db.latencyMs,
    backupAgeHours: backupAge,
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
