/**
 * The restore drill, and the checks that stand between a file and a copy.
 *
 * The first three tests need no database: they are about the rules the service
 * applies to a file (does it open, does it end where a dump ends, is there room
 * for it). The last two restore a real copy into a real scratch database, which
 * needs a pg_dump that matches the server and a role that may create databases;
 * both skip with the reason when the machine cannot provide them, rather than
 * passing while testing nothing.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { after, before, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createUser } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'
import { env } from '../../config/env.js'
import { assertDumpComplete, requiredBytes, state } from '../../modules/backups/service.js'
import { manifestOf } from '../../modules/backups/manifest.js'
import {
  compareDatabases,
  createScratch,
  drill,
  dropScratch,
  restoreFile,
  scratchDatabases,
  scratchName,
} from '../../modules/backups/restore.js'

let app: FastifyInstance
let adminToken: string
let keeperToken: string
let folder: string

const COMPLETE = '--\n-- PostgreSQL database dump\n--\n\nCREATE TABLE t (id int);\n\n--\n-- PostgreSQL database dump complete\n--\n'

before(async () => {
  await ensureSchema()
  await resetDatabase()
  ;({ app } = await buildTestApp())
  await createUser({ username: 'admin1', role: 'admin' })
  adminToken = (await loginAs(app, 'admin1')).accessToken
  await createUser({ username: 'keeper1', role: 'storekeeper' })
  keeperToken = (await loginAs(app, 'keeper1')).accessToken
  folder = mkdtempSync(join(tmpdir(), 'backup-checks-'))
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
  rmSync(folder, { recursive: true, force: true })
})

describe('what counts as a copy', () => {
  test('a dump that ends where pg_dump ends is a copy', async () => {
    const path = join(folder, 'complete.sql.gz')
    writeFileSync(path, gzipSync(COMPLETE))
    assert.equal(await assertDumpComplete(path), Buffer.byteLength(COMPLETE))
  })

  test('a dump cut short is refused, whatever its hash says', async () => {
    const path = join(folder, 'short.sql.gz')
    writeFileSync(path, gzipSync(COMPLETE.slice(0, 60)))
    await assert.rejects(assertDumpComplete(path), /incomplete/)
  })

  test('a gzip that does not open is refused', async () => {
    const path = join(folder, 'broken.sql.gz')
    const bytes = gzipSync(COMPLETE)
    writeFileSync(path, bytes.subarray(0, bytes.length - 20))
    await assert.rejects(assertDumpComplete(path), /does not open as gzip|incomplete/)
  })

  test('room is needed for the floor or three copies, whichever is larger', () => {
    const floor = env.BACKUP_MIN_FREE_MB * 1024 * 1024
    assert.equal(requiredBytes(null), floor)
    assert.equal(requiredBytes(1024), floor)
    assert.equal(requiredBytes(floor), floor * 3)
  })
})

describe('GET /backups/status', () => {
  test('the admin reads the state of the copies', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/backups/status',
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as {
      state: string
      warnings: string[]
      copy: { state: string }
      check: unknown
      checks: unknown[]
      diskFreeBytes: number | null
    }
    // No copy has been taken in this test, which is exactly what it must say.
    assert.equal(body.state, 'missing')
    assert.ok(body.warnings.includes('backup_missing'))
    assert.equal(body.copy.state, 'not_configured')
    assert.equal(body.check, null)
    assert.deepEqual(body.checks, [])
    assert.ok(body.diskFreeBytes === null || body.diskFreeBytes > 0)
  })

  test('a storekeeper cannot read it', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/backups/status',
      headers: authHeader(keeperToken),
    })
    assert.equal(response.statusCode, 403)
  })
})

/**
 * The tools a real drill needs: a pg_dump that matches the server (the service
 * refuses an older one) and a role that may create a database. Both are checked
 * here so the drill tests skip with a reason instead of failing for a reason that
 * has nothing to do with the code.
 */
function realDump(): { path: string; major: number } | null {
  const path = process.env.PG_DUMP_PATH_REAL ?? env.PG_DUMP_PATH
  try {
    const out = execFileSync(path, ['--version'], { encoding: 'utf8' })
    const major = Number(/\(PostgreSQL\)\s+(\d+)/.exec(out)?.[1] ?? NaN)
    if (Number.isNaN(major)) return null
    return { path, major }
  } catch {
    return null
  }
}

async function serverMajor(): Promise<number> {
  const response = await app.inject({ method: 'GET', url: '/health' })
  const body = response.json() as { versions: { postgres: string | null } }
  return Number(/PostgreSQL (\d+)/.exec(body.versions.postgres ?? '')?.[1] ?? 0)
}

async function makeCopy(file: string): Promise<string> {
  const dump = realDump()
  assert.ok(dump !== null, 'a pg_dump must exist for this test')
  execFileSync(
    dump.path,
    [
      '--format=plain',
      '--no-owner',
      '--no-privileges',
      '--schema=public',
      '--file',
      file,
      process.env.DATABASE_OWNER_URL ?? process.env.DATABASE_URL ?? '',
    ],
    { env: { ...process.env } },
  )
  return file
}

describe('restoring a real copy', () => {
  test('every table comes back, row for row', async (t) => {
    const dump = realDump()
    if (dump === null || dump.major < (await serverMajor())) {
      t.skip(`no pg_dump matching the server on this machine (found ${dump?.major ?? 'none'})`)
      return
    }
    const scratch = scratchName()
    try {
      await createScratch(scratch)
    } catch (error) {
      t.skip(`cannot create a scratch database: ${(error as Error).message}`)
      return
    }

    try {
      const copy = await makeCopy(join(folder, 'real.sql'))
      // The baseline the run records when it takes a copy.
      const manifest = await manifestOf(process.env.DATABASE_OWNER_URL ?? process.env.DATABASE_URL ?? '')
      await restoreFile(copy, scratch)
      const restored = new URL(process.env.DATABASE_OWNER_URL ?? process.env.DATABASE_URL ?? '')
      restored.pathname = `/${scratch}`
      const result = await compareDatabases(
        process.env.DATABASE_OWNER_URL ?? process.env.DATABASE_URL ?? '',
        restored.toString(),
        manifest,
      )
      assert.deepEqual(result.mismatches, [], `the restored copy differs: ${result.mismatches.join('; ')}`)
      assert.ok(result.tables > 10, 'the comparison looked at the real schema')
      assert.equal(result.migrations > 0, true)
    } finally {
      await dropScratch(scratch)
    }
  })

  test('a copy that lost a row is caught', async (t) => {
    const dump = realDump()
    if (dump === null || dump.major < (await serverMajor())) {
      t.skip('no pg_dump matching the server on this machine')
      return
    }
    const scratch = scratchName()
    try {
      await createScratch(scratch)
    } catch (error) {
      t.skip(`cannot create a scratch database: ${(error as Error).message}`)
      return
    }

    try {
      const copy = await makeCopy(join(folder, 'lossy.sql'))
      const manifest = await manifestOf(process.env.DATABASE_OWNER_URL ?? process.env.DATABASE_URL ?? '')
      await restoreFile(copy, scratch)
      // Delete a row from the restored copy: the comparison must see it.
      const pg = await import('pg')
      const client = new pg.Client({
        connectionString: (() => {
          const url = new URL(process.env.DATABASE_OWNER_URL ?? process.env.DATABASE_URL ?? '')
          url.pathname = `/${scratch}`
          return url.toString()
        })(),
      })
      await client.connect()
      await client.query('DELETE FROM settings WHERE key = (SELECT key FROM settings ORDER BY key LIMIT 1)')
      await client.end()

      const restored = new URL(process.env.DATABASE_OWNER_URL ?? process.env.DATABASE_URL ?? '')
      restored.pathname = `/${scratch}`
      const result = await compareDatabases(
        process.env.DATABASE_OWNER_URL ?? process.env.DATABASE_URL ?? '',
        restored.toString(),
        manifest,
      )
      assert.ok(result.mismatches.length > 0, 'a missing row has to be reported')
      assert.match(result.mismatches.join(' '), /settings/)
    } finally {
      await dropScratch(scratch)
    }
  })
})

describe('the scratch database', () => {
  test('a drill that fails still drops its scratch database', async (t) => {
    const dump = realDump()
    if (dump === null || dump.major < (await serverMajor())) {
      t.skip('no pg_dump matching the server on this machine')
      return
    }
    const before = await scratchDatabases().catch(() => null)
    if (before === null) {
      t.skip('cannot create a scratch database with this role')
      return
    }

    // A copy that cannot load: the drill throws, and the database it had already
    // created must not be left behind.
    const broken = join(folder, 'broken.sql.gz')
    writeFileSync(broken, gzipSync('CREATE TABLE t (id int);\n'))
    await assert.rejects(drill({ path: broken }))
    assert.deepEqual(await scratchDatabases(), before, 'nothing is left behind after a failed drill')
  })
})

describe('the state of the copies', () => {
  test('says "missing" when nothing has been taken', async () => {
    const current = await state()
    assert.equal(current.state, 'missing')
    assert.ok(current.warnings.includes('backup_missing'))
  })
})
