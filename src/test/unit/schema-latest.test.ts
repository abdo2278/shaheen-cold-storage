/**
 * The one number the schema check depends on cannot drift.
 *
 * `schemaState()` answers "is this database the one the build expects?" by asking
 * whether the newest shipped migration is applied. A built install ships dist/
 * without the .sql files, so that newest migration is a constant
 * (src/db/schema-version.ts) - and a constant is exactly the thing that goes stale the
 * first time somebody adds a migration and forgets it. This test fails on that
 * commit instead of on his machine.
 */
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { LATEST_MIGRATION } from '../../db/schema-version.js'

test('LATEST_MIGRATION is the newest migration on disk', () => {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'db', 'migrations')
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
  const newest = files[files.length - 1]
  assert.equal(LATEST_MIGRATION, newest, `src/db/schema-version.ts says ${LATEST_MIGRATION}, the newest file is ${newest}`)
})
