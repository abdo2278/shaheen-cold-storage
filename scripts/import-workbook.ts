/**
 * Runs the import from the command line against a real workbook.
 *
 * Why a script as well as the endpoints: the owner's workbook is the thing that
 * decides whether the import is right, and reading its preview from a terminal is
 * faster than uploading it a dozen times while the rules are being tuned. It
 * calls the same service the endpoints call, so what it reports is what the
 * browser would show.
 *
 *   npx tsx scripts/import-workbook.ts <file.xlsx>                 preview only
 *   npx tsx scripts/import-workbook.ts <file.xlsx> --out p.json    preview, save the summary
 *   npx tsx scripts/import-workbook.ts <file.xlsx> --commit \
 *       --map "محمود محمد محمود=mahmoud" --map "محمد شوقي=shokry"
 *
 * The workbook is real company data: it is read from where it lies and never
 * copied into the repository.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { closePool, query } from '../src/db/pool.js'
import { commit, preview, type ImportActor } from '../src/modules/import/service.js'

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  return index === -1 ? undefined : process.argv[index + 1]
}

function args(name: string): string[] {
  const out: string[] = []
  process.argv.forEach((value, index) => {
    if (value === `--${name}` && process.argv[index + 1] !== undefined) out.push(process.argv[index + 1]!)
  })
  return out
}

const file = process.argv[2]
if (file === undefined || file.startsWith('--')) {
  console.error('usage: tsx scripts/import-workbook.ts <file.xlsx> [--out summary.json] [--commit --map "name=username"]')
  process.exit(2)
}

const admin = await query<{ id: string; username: string; role: string }>(
  `SELECT id, username, role::text AS role FROM users WHERE role = 'admin' AND is_active = true ORDER BY created_at LIMIT 1`,
)
if (admin[0] === undefined) {
  console.error('no active admin user: create one with npm run create-admin first')
  process.exit(2)
}
const actor: ImportActor = { userId: admin[0].id, role: 'admin', requestId: 'cli', deviceId: null }

const buffer = await readFile(file)
const started = Date.now()
const result = await preview({ fileName: basename(file), buffer, actor })
const summary = result.summary

console.log(`\n=== ${summary.file.name}`)
console.log(`sha256 ${summary.file.sha256}  ${summary.file.byteSize} bytes  preview in ${Date.now() - started} ms`)
console.log(`run ${result.runId}  token ${result.token}`)

console.log('\n-- sheets')
for (const sheet of summary.sheets) {
  const note = sheet.note === undefined ? '' : `  (${sheet.note})`
  console.log(
    `  ${sheet.kind.padEnd(9)} ${sheet.name.padEnd(18)} rows ${String(sheet.dataRows).padStart(5)}  valid ${String(sheet.validRows).padStart(5)}  rejected ${String(sheet.rejectedRows).padStart(4)}  skipped ${String(sheet.skippedRows).padStart(4)}${note}`,
  )
}

console.log('\n-- counts')
for (const [key, value] of Object.entries(summary.counts)) console.log(`  ${key.padEnd(22)} ${value}`)

console.log('\n-- workbook totals')
console.log(`  chamber original cartons  ${summary.workbookTotals.chamberOriginalCartons}`)
console.log(`  chamber current cartons   ${summary.workbookTotals.chamberCurrentCartons}`)
for (const [type, qty] of Object.entries(summary.workbookTotals.byType)) console.log(`  ${type.padEnd(24)} ${qty}`)

console.log('\n-- issues')
if (summary.issues.length === 0) console.log('  none')
for (const issue of summary.issues) {
  console.log(`  [${issue.severity}] ${issue.code} × ${issue.count} — ${issue.message}`)
  for (const example of issue.examples.slice(0, 3)) {
    console.log(`      ${example.sheet} row ${example.rowNo}: ${example.detail}`)
  }
}

console.log('\n-- reconciliation (what the checks find before anything is written)')
console.log(`  ${result.reconciliation.passed} passed, ${result.reconciliation.failed} failed`)
for (const check of result.reconciliation.checks) {
  console.log(`  ${check.pass ? 'PASS' : 'FAIL'} ${check.code} ${check.title}`)
  console.log(`        expected: ${check.expected}`)
  console.log(`        actual:   ${check.actual}`)
  for (const row of check.rows.slice(0, 6)) console.log(`        · ${row}`)
  if (check.note !== undefined) console.log(`        note: ${check.note}`)
}

console.log('\n-- storekeepers in the workbook')
for (const person of summary.storekeepers) console.log(`  ${person.name}: ${person.rows} rows`)

const out = arg('out')
if (out !== undefined) {
  await writeFile(out, JSON.stringify({ runId: result.runId, token: result.token, summary }, null, 2))
  console.log(`\nsummary written to ${out}`)
}

if (process.argv.includes('--commit')) {
  const usernames = new Map(args('map').map((pair) => {
    const [name, username] = pair.split('=')
    return [name ?? '', username ?? ''] as const
  }))
  const storekeeperMap: Record<string, string> = {}
  for (const [name, username] of usernames) {
    const user = await query<{ id: string }>('SELECT id FROM users WHERE username = $1', [username])
    if (user[0] === undefined) {
      console.error(`no user named ${username}`)
      process.exit(2)
    }
    storekeeperMap[name] = user[0].id
  }

  const committed = await commit({ token: result.token, actor, storekeeperMap, allowPartial: true })
  console.log(`\n=== committed: ${committed.imported} movements imported, ${committed.rejected} rejected`)
  console.log(`reconciliation: ${committed.reconciliation.passed} passed, ${committed.reconciliation.failed} failed`)
  for (const check of committed.reconciliation.checks) {
    console.log(`  ${check.pass ? 'PASS' : 'FAIL'} ${check.code} ${check.title}: ${check.actual}`)
    for (const row of check.rows.slice(0, 5)) console.log(`        ${row}`)
  }
}

await closePool()
