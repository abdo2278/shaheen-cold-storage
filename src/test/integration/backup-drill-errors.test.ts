/**
 * A drill that cannot run says why, and a database that refuses is never
 * anonymous (owner, 2026-12-14).
 *
 * He pressed «جرّب الاسترجاع» and got «حصل خطأ في السيرفر». The drill itself was
 * careful: every failure inside it became a failed check with a reason. What was
 * not careful was the row the drill opens before it starts, and the error mapper
 * behind it: a database that refused the INSERT (a grant that was never
 * re-applied after a migration, or a table a migration had not created yet)
 * threw outside the guarded block, and a permission error had no name anywhere in
 * the app, so both arrived as the same dead end.
 *
 * These tests break the database on purpose and assert the answer names the fix.
 */
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, ownerSql, resetDatabase } from '../helpers/db.js'
import { createUser } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string
let adminId: string

/** The folder the drill reads copies from; the default the app uses. */
const BACKUP_DIR = resolve(process.cwd(), process.env.BACKUP_DIR ?? 'var/backups')
const COPY_NAME = 'drill-errors-test.sql.gz'

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  const admin = await createUser({ username: 'admin1', role: 'admin' })
  adminId = admin.id
  adminToken = (await loginAs(app, 'admin1')).accessToken

  // A finished copy on disk and in the register: the drill resolves it before it
  // writes anything, so every one of these tests needs it to exist.
  mkdirSync(BACKUP_DIR, { recursive: true })
  writeFileSync(resolve(BACKUP_DIR, COPY_NAME), gzipSync(Buffer.from('CREATE TABLE probe (id int);\n')))
  await ownerSql(
    `INSERT INTO backups (kind, status, started_at, finished_at, byte_size, sha256, file_name, created_by)
     VALUES ('manual', 'done', now() - interval '1 hour', now() - interval '59 minutes', 40, repeat('a', 64), $1, $2)`,
    [COPY_NAME, adminId],
  )
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

type CheckAnswer = {
  passed: boolean
  code: string | null
  check: { status: string; detail: string | null }
}

function drill() {
  return app.inject({
    method: 'POST',
    url: '/api/v1/backups/check',
    headers: { ...authHeader(adminToken), 'content-type': 'application/json' },
    payload: {},
  })
}

/**
 * The words a screen needs for a code, from the dictionary the app ships.
 *
 * The codes and their Arabic sentences moved out of `web/src/i18n.ts` into
 * `web/src/error-messages/`, which spreads them into i18n under `errors`. The
 * test reads the file that owns them now, and only the Arabic block of it: the
 * English block repeats the same keys.
 */
function arabicFor(code: string): string {
  const files = ['web/src/error-messages/sentences.ts', 'web/src/i18n.ts']
  for (const file of files) {
    const source = readFileSync(resolve(process.cwd(), file), 'utf8')
    const start = source.indexOf('AR_ERRORS')
    const end = source.indexOf('EN_ERRORS')
    const arabic = start !== -1 && end > start ? source.slice(start, end) : source
    const line = arabic.split('\n').find((row) => row.trimStart().startsWith(`${code}:`))
    if (line === undefined) continue
    const value = line.slice(line.indexOf(':') + 1)
    assert.match(value, /[\u0600-\u06FF]/, `${code} has no Arabic words: ${line.trim()}`)
    return line
  }
  assert.fail(`no entry for ${code} in the dictionary`)
}

describe('a drill that cannot run', () => {
  test('a refused register write is a named failed check, not a 500', async () => {
    arabicFor('DB_PERMISSION_DENIED')
    await ownerSql('REVOKE INSERT ON backup_checks FROM shaheen_app')
    try {
      const response = await drill()
      assert.equal(response.statusCode, 200, response.body)
      const body = response.json() as CheckAnswer
      assert.equal(body.passed, false)
      assert.equal(body.code, 'DB_PERMISSION_DENIED')
      assert.equal(body.check.status, 'failed')
      // The English sentence is kept for the log and for support, and the code is
      // what the screen speaks.
      assert.match(body.check.detail ?? '', /permission denied for table backup_checks/)
    } finally {
      await ownerSql('GRANT SELECT, INSERT, UPDATE ON backup_checks TO shaheen_app')
    }
  })

  test('a table the build needs and the database does not have names the migration', async () => {
    arabicFor('DB_SCHEMA_OUT_OF_DATE')
    await ownerSql('ALTER TABLE backup_checks RENAME TO backup_checks_hold')
    try {
      const response = await drill()
      assert.equal(response.statusCode, 200, response.body)
      const body = response.json() as CheckAnswer
      assert.equal(body.passed, false)
      assert.equal(body.code, 'DB_SCHEMA_OUT_OF_DATE')

      // The same condition on any other route is named too, not turned into
      // "Something went wrong on the server".
      const status = await app.inject({
        method: 'GET',
        url: '/api/v1/backups/status',
        headers: authHeader(adminToken),
      })
      assert.equal(status.statusCode, 500)
      const failure = status.json() as { error: { code: string; message: string } }
      assert.equal(failure.error.code, 'DB_SCHEMA_OUT_OF_DATE')
      assert.match(failure.error.message, /npm run migrate/)
    } finally {
      await ownerSql('ALTER TABLE backup_checks_hold RENAME TO backup_checks')
    }
  })

  test('a permission the database refuses is named wherever it happens', async () => {
    await ownerSql('REVOKE SELECT ON backup_checks FROM shaheen_app')
    try {
      const status = await app.inject({
        method: 'GET',
        url: '/api/v1/backups/status',
        headers: authHeader(adminToken),
      })
      assert.equal(status.statusCode, 500)
      const failure = status.json() as { error: { code: string; message: string } }
      assert.equal(failure.error.code, 'DB_PERMISSION_DENIED')
      assert.match(failure.error.message, /npm run db:grants/)
    } finally {
      await ownerSql('GRANT SELECT, INSERT, UPDATE ON backup_checks TO shaheen_app')
    }
  })
})

describe('the last failed run', () => {
  test('carries the code the screen speaks, beside the English sentence for the log', async () => {
    arabicFor('PG_DUMP_VERSION')
    // A copy that succeeded, then a run after it that failed the way a mismatched
    // pg_dump fails. The page used to print the sentence itself, in English, in
    // the middle of an Arabic panel.
    await ownerSql(
      `INSERT INTO backups (kind, status, started_at, finished_at, byte_size, sha256, file_name, created_by)
       VALUES ('nightly', 'failed', now(), now(), null, null, null, $1)`,
      [adminId],
    )
    await ownerSql(
      `UPDATE backups SET error = $1, error_code = $2 WHERE status = 'failed'`,
      ['pg_dump is version 14 and the database is version 17; the copy would not restore', 'PG_DUMP_VERSION'],
    )

    const status = await app.inject({
      method: 'GET',
      url: '/api/v1/backups/status',
      headers: authHeader(adminToken),
    })
    assert.equal(status.statusCode, 200, status.body)
    const body = status.json() as {
      lastError: { at: string; code: string | null; message: string } | null
    }
    assert.ok(body.lastError !== null)
    assert.equal(body.lastError.code, 'PG_DUMP_VERSION')
    // The sentence is still there for support; the screen does not print it.
    assert.match(body.lastError.message, /pg_dump is version 14/)
  })

  test('a run recorded before the code was kept says the generic line instead of English', async () => {
    await ownerSql(
      `INSERT INTO backups (kind, status, started_at, finished_at, error, created_by)
       VALUES ('nightly', 'failed', now(), now(), 'some old English sentence', $1)`,
      [adminId],
    )
    const status = await app.inject({
      method: 'GET',
      url: '/api/v1/backups/status',
      headers: authHeader(adminToken),
    })
    const body = status.json() as { lastError: { code: string | null } | null }
    assert.equal(body.lastError?.code ?? null, null)
  })
})

describe('the drill still works when the database is healthy', () => {
  test('a copy that is not a real dump is named as an unusable copy, not as a missing migration', async () => {
    arabicFor('RESTORE_COPY_INCOMPLETE')
    const response = await drill()
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as CheckAnswer & { scratchDropped: boolean; dropError: string | null }
    // The probe file is not a dump of this database, so the restored copy has no
    // tables to compare. That is the copy's fault, not the live database's: the
    // operator must not be sent to run migrations.
    assert.equal(body.passed, false)
    assert.equal(body.code, 'RESTORE_COPY_INCOMPLETE')
    assert.ok((body.check.detail ?? '').length > 0)
    // And the drill did drop its scratch database: saying otherwise would send
    // him to clean up something that is not there.
    assert.equal(body.scratchDropped, true)
    assert.equal(body.dropError, null)
    const rows = await appSql<{ n: string }>(`SELECT count(*)::text AS n FROM backup_checks`)
    assert.equal(rows[0]!.n, '1')
    const left = await appSql<{ n: string }>(
      `SELECT count(*)::text AS n FROM pg_database WHERE datname LIKE 'shaheen_restore_check_%'`,
    )
    assert.equal(left[0]!.n, '0')
  })
})
