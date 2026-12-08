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
}

export async function buildHealthReport(): Promise<HealthReport> {
  const db = await checkDatabase()

  return {
    status: db.ok ? 'ok' : 'error',
    version: readVersion(),
    db: db.ok ? 'up' : 'down',
    dbLatencyMs: db.latencyMs,
    // Phase 7 writes the nightly backup task and this number comes from it.
    backupAgeHours: null,
    // Phase 3 starts the PDF worker; Phase 5 adds the Arabic font self-check.
    pdfWorker: 'not_configured',
    fontCheck: 'not_configured',
    versions: {
      node: process.version,
      // "PostgreSQL 17.12 on x86_64-..." -> "PostgreSQL 17.12"
      postgres: db.version === null ? null : db.version.split(' ').slice(0, 2).join(' '),
    },
    uptimeSeconds: Math.round(process.uptime()),
  }
}
