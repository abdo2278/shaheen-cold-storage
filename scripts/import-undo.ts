/**
 * Undoes one import run from the command line.
 *
 *   npx tsx scripts/import-undo.ts <runId>
 *
 * It calls the same service the endpoint calls, so its refusals are the endpoint's
 * refusals, and it prints what it removed.
 */
import { closePool, query } from '../src/db/pool.js'
import { undoRun } from '../src/modules/import/undo.js'

const runId = process.argv[2]
if (runId === undefined || runId.startsWith('--')) {
  console.error('usage: tsx scripts/import-undo.ts <runId>')
  process.exit(2)
}
const admin = await query<{ id: string; role: string }>(
  `SELECT id, role::text AS role FROM users WHERE role = 'admin' AND is_active = true ORDER BY created_at LIMIT 1`,
)
if (admin[0] === undefined) {
  console.error('no active admin user')
  process.exit(2)
}
try {
  const result = await undoRun(runId, { userId: admin[0].id, role: 'admin', requestId: 'cli', deviceId: null })
  console.log(JSON.stringify(result, null, 2))
} catch (error) {
  console.error('refused:', error instanceof Error ? error.message : error)
  process.exitCode = 1
}
await closePool()
