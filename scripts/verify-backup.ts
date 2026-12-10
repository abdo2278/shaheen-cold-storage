/**
 * Loads a copy into a scratch database and compares it with the live one.
 *
 *   npm run backup:check                     the newest finished copy
 *   npm run backup:check -- --id <uuid>      one row from the register
 *   npm run backup:check -- --file <path>    a copy you downloaded and copied back
 *   npm run backup:check -- --keep           leave the scratch database behind
 *
 * Exit code 0 means every table, sequence and migration matched. 1 means the
 * copy did not restore or did not match, and the differences are printed.
 */
import { closePool } from '../src/db/pool.js'
import { logger } from '../src/config/logger.js'
import { runCheck } from '../src/modules/backups/checks.js'

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  if (index === -1) return undefined
  const value = process.argv[index + 1]
  return value !== undefined && !value.startsWith('--') ? value : undefined
}

function flag(name: string): boolean {
  return process.argv.includes(`--${name}`)
}

async function main(): Promise<boolean> {
  const outcome = await runCheck({
    backupId: argument('id'),
    path: argument('file'),
    keep: flag('keep'),
    onProgress: (line) => console.log(`  ${line}`),
  })

  const { check, result, backup } = outcome
  console.log('')
  console.log(`restore check: ${check.status.toUpperCase()}`)
  if (backup !== null) {
    console.log(`  copy        ${backup.fileName ?? '(unnamed)'}  ${backup.byteSize ?? 0} bytes`)
    console.log(`  sha256      ${backup.sha256 ?? '(none recorded)'}`)
  }
  if (check.scratchDatabase !== null) console.log(`  scratch db  ${check.scratchDatabase}`)
  if (result !== null) {
    console.log(`  compared    ${result.tables} tables, ${result.rows} rows, ${result.sequences} sequences, ${result.migrations} migrations`)
    if (result.mismatches.length === 0) {
      console.log('  result      every row matched the source')
    } else {
      console.log(`  result      ${result.mismatches.length} differences:`)
      for (const line of result.mismatches.slice(0, 20)) console.log(`              ${line}`)
    }
    if (result.proven) {
      console.log('  proven      compared with the manifest recorded when the copy was taken')
    } else {
      console.log('  proven      NO: this file carries no manifest, so only its tables were checked')
    }
    for (const line of result.changed.slice(0, 20)) console.log(`  changed     ${line}`)
    if (result.skipped.length > 0) console.log(`  skipped     ${result.skipped.join(', ')}`)
  }
  if (outcome.dropError !== null) console.log(`  scratch     NOT DROPPED: ${outcome.dropError}`)
  else if (outcome.scratchDropped) console.log('  scratch     dropped')
  if (check.detail !== null) console.log(`  detail      ${check.detail}`)
  console.log('')
  return outcome.passed
}

main()
  .then(async (passed) => {
    await closePool()
    process.exit(passed ? 0 : 1)
  })
  .catch(async (error: unknown) => {
    logger.error({ err: error }, 'the restore check could not run')
    await closePool()
    process.exit(1)
  })
