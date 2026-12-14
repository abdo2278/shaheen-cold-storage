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

/** The words a screen needs for a code, from the dictionary the app ships. */
function arabicFor(code: string): string {
  const source = readFileSync(resolve(process.cwd(), 'web/src/i18n.ts'), 'utf8')
  const line = source.split('\n').find((row) => row.trimStart().startsWith(`${code}:`))
  assert.ok(line !== undefined, `no entry for ${code} in the dictionary`)
  const value = line.slice(line.indexOf(':') + 1)
  assert.match(value, /[\u0600-\u06FF]/, `${code} has no Arabic words: ${line.trim()}`)
  return line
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

describe('the drill still works when the database is healthy', () => {
  test('a copy that is not a real dump is a failed check with a reason, and the row records it', async () => {
    const response = await drill()
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as CheckAnswer
    // A probe file is not a backup of this database: the drill runs, compares and
    // says so. The point here is that it answers at all, and that it recorded a
    // row rather than leaving the register without one.
    assert.equal(body.passed, false)
    assert.ok((body.check.detail ?? '').length > 0)
    const rows = await appSql<{ n: string }>(`SELECT count(*)::text AS n FROM backup_checks`)
    assert.equal(rows[0]!.n, '1')
  })
})
