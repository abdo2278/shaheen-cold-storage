/**
 * النسخ الاحتياطي (the database copy).
 *
 * A copy is only worth anything if it exists as a file, is registered, and can be
 * downloaded by the person who asked for it. These tests take a real copy of the
 * test database through the API and check all three, plus the two refusals that
 * matter: a storekeeper cannot take or fetch one, and a copy that did not finish
 * has no file to hand out.
 */
import assert from 'node:assert/strict'
import { chmodSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createUser } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'
import { latestAgeHours } from '../../modules/backups/service.js'
import { env } from '../../config/env.js'

let app: FastifyInstance
let adminToken: string
let keeperToken: string
/**
 * A stand-in for pg_dump.
 *
 * The database on this machine is PostgreSQL 17 and the only pg_dump installed is
 * 14, so a real dump cannot be taken here (and the service refuses that pair, by
 * design: see the version test below). What the code owns is the plumbing around
 * the tool: the register row, the gzip, the hash, the download and the
 * permissions. This script stands in for the tool and does its one job, writing
 * bytes to --file.
 */
const stubDump = join(tmpdir(), 'fake-pg_dump.sh')
const partialDump = join(tmpdir(), 'partial-pg_dump.sh')

function writeStub(): void {
  writeFileSync(
    stubDump,
    `#!/bin/sh
case "$1" in
  --version) echo "pg_dump (PostgreSQL) 99.0"; exit 0 ;;
esac
file=""
prev=""
for arg in "$@"; do
  if [ "$prev" = "--file" ]; then file="$arg"; fi
  prev="$arg"
done
[ -z "$file" ] && { echo "no --file" >&2; exit 2; }
# A dump that looks like the real thing: pg_dump writes this header first and
# this line last, and the service now opens the file and looks for the last one.
{
  printf -- '--\n-- PostgreSQL database dump\n--\n\n'
  printf 'CREATE TABLE stub (id int);\n'
  printf -- '--\n-- PostgreSQL database dump complete\n--\n'
} > "$file"
exit 0
`,
  )
  chmodSync(stubDump, 0o755)
}

type Row = {
  id: string
  kind: string
  status: string
  byteSize: number | null
  sha256: string | null
  fileName: string | null
}

before(async () => {
  await ensureSchema()
  writeStub()
  process.env.PG_DUMP_PATH = stubDump
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  await createUser({ username: 'admin1', role: 'admin' })
  adminToken = (await loginAs(app, 'admin1')).accessToken
  await createUser({ username: 'keeper1', role: 'storekeeper' })
  keeperToken = (await loginAs(app, 'keeper1')).accessToken
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('database copies', () => {
  test('the button writes a gzipped copy, registers it and hands it back', async () => {
    const made = await app.inject({
      method: 'POST',
      url: '/api/v1/backups',
      headers: authHeader(adminToken),
    })
    assert.equal(made.statusCode, 201, made.body)
    const row = made.json() as Row
    assert.equal(row.kind, 'manual')
    assert.equal(row.status, 'done')
    assert.ok((row.byteSize ?? 0) > 0, 'the file has bytes')
    assert.match(row.sha256 ?? '', /^[0-9a-f]{64}$/)
    assert.match(row.fileName ?? '', /^shaheen-\d{4}-\d{2}-\d{2}-\d{4}-manual\.sql\.gz$/)

    const path = resolve(process.cwd(), env.BACKUP_DIR, row.fileName!)
    assert.ok(existsSync(path), 'the file is on disk where the register says')
    const head = readFileSync(path).subarray(0, 2)
    assert.deepEqual([...head], [0x1f, 0x8b], 'a gzip file, not plain text')

    const list = (await app.inject({
      method: 'GET',
      url: '/api/v1/backups',
      headers: authHeader(adminToken),
    })).json() as { data: Row[] }
    assert.equal(list.data[0]!.id, row.id)
    assert.equal(list.data[0]!.status, 'done')

    const download = await app.inject({
      method: 'GET',
      url: `/api/v1/backups/${row.id}/download`,
      headers: authHeader(adminToken),
    })
    assert.equal(download.statusCode, 200, download.body)
    assert.match(String(download.headers['content-type']), /application\/gzip/)
    assert.match(String(download.headers['content-disposition']), /attachment; filename="shaheen-/)
    assert.deepEqual([...download.rawPayload.subarray(0, 2)], [0x1f, 0x8b])

    assert.equal(await latestAgeHours(), 0, 'the health page reads this as "a copy from this hour"')
    rmSync(path, { force: true })
  })

  test('a storekeeper can neither take a copy nor list one', async () => {
    const take = await app.inject({
      method: 'POST',
      url: '/api/v1/backups',
      headers: authHeader(keeperToken),
    })
    assert.equal(take.statusCode, 403, 'a copy is every row in the system')
    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/backups',
      headers: authHeader(keeperToken),
    })
    assert.equal(list.statusCode, 403)
  })

  test('a pg_dump older than the server is refused before anything is written', async () => {
    // The real tool on this machine is 14 and the server is newer: the run must
    // stop and say which two versions disagreed, rather than leave a file that
    // cannot be restored.
    process.env.PG_DUMP_PATH = '/usr/lib/postgresql/14/bin/pg_dump'
    try {
      const refused = await app.inject({
        method: 'POST',
        url: '/api/v1/backups',
        headers: authHeader(adminToken),
      })
      assert.equal(refused.statusCode, 409, refused.body)
      assert.equal((refused.json() as { error: { code: string } }).error.code, 'PG_DUMP_VERSION')
      const list = (await app.inject({
        method: 'GET',
        url: '/api/v1/backups',
        headers: authHeader(adminToken),
      })).json() as { data: Row[] }
      assert.deepEqual(list.data, [], 'a refused run leaves no half-written copy behind')
    } finally {
      process.env.PG_DUMP_PATH = stubDump
    }
  })

  test('a dump that stops before the end is refused and deleted', async () => {
    // A dump cut short by a full disk or a killed process still gzips and still
    // hashes; what it does not have is the line pg_dump writes last.
    writeFileSync(
      partialDump,
      `#!/bin/sh
case "$1" in
  --version) echo "pg_dump (PostgreSQL) 99.0"; exit 0 ;;
esac
file=""
prev=""
for arg in "$@"; do
  if [ "$prev" = "--file" ]; then file="$arg"; fi
  prev="$arg"
done
printf -- '--\\n-- PostgreSQL database dump\\n--\\n\\nCOPY public.items (id) FROM stdin;\\n' > "$file"
exit 0
`,
    )
    chmodSync(partialDump, 0o755)
    process.env.PG_DUMP_PATH = partialDump
    try {
      const made = await app.inject({
        method: 'POST',
        url: '/api/v1/backups',
        headers: authHeader(adminToken),
      })
      assert.equal(made.statusCode, 201, made.body)
      const row = made.json() as Row & { error: string | null }
      assert.equal(row.status, 'failed')
      assert.match(row.error ?? '', /incomplete/)
      assert.equal(row.fileName, null, 'a copy that did not finish is not named like one')
      const dir = resolve(process.cwd(), env.BACKUP_DIR)
      const leftovers = readdirSync(dir).filter((name) => name.endsWith('.part') || name.endsWith('.part.gz'))
      assert.deepEqual(leftovers, [], 'the half-written file is removed')
    } finally {
      process.env.PG_DUMP_PATH = stubDump
    }
  })

  test('a copy that did not finish has no file to hand out', async () => {
    const made = await app.inject({
      method: 'POST',
      url: '/api/v1/backups',
      headers: authHeader(adminToken),
    })
    const row = made.json() as Row
    const path = resolve(process.cwd(), env.BACKUP_DIR, row.fileName!)
    rmSync(path, { force: true })
    const download = await app.inject({
      method: 'GET',
      url: `/api/v1/backups/${row.id}/download`,
      headers: authHeader(adminToken),
    })
    assert.equal(download.statusCode, 404, 'the row exists but the bytes do not')
  })
})
