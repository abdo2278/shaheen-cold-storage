/**
 * The audit log (plan sections 6.6 and 7.21).
 *
 * Three properties are tested here, in increasing order of importance:
 *   - every write leaves a row, and a failed write leaves none;
 *   - the hash chain verifies, and detects an edited row;
 *   - the table cannot be changed by the application role, and cannot be changed
 *     by the owner either, because the trigger fires for everyone.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, ownerSql, resetDatabase } from '../helpers/db.js'
import { createCategory, createUser } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string
let adminId: string

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  const admin = await createUser({ username: 'admin1', role: 'admin' })
  adminId = admin.id
  adminToken = (await loginAs(app, 'admin1')).accessToken
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

async function verify(): Promise<{ checked: number; firstBrokenId: number | null }> {
  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/audit/verify',
    headers: authHeader(adminToken),
  })
  assert.equal(response.statusCode, 200)
  return response.json() as { checked: number; firstBrokenId: number | null }
}

describe('every write leaves a row', () => {
  test('a successful write is recorded with its actor and entity', async () => {
    const category = await createCategory()

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/v1/categories/${category.id}`,
      headers: authHeader(adminToken),
      payload: { nameAr: 'لحوم مجمدة' },
    })
    assert.equal(response.statusCode, 200)

    const rows = await appSql<{
      actor_user_id: string
      role_at_time: string
      entity: string
      entity_id: string
      request_id: string | null
    }>(
      "SELECT actor_user_id, role_at_time, entity, entity_id, request_id FROM audit_log WHERE action = 'category.updated'",
    )

    assert.equal(rows.length, 1)
    assert.equal(rows[0]!.actor_user_id, adminId)
    assert.equal(rows[0]!.role_at_time, 'admin')
    assert.equal(rows[0]!.entity, 'category')
    assert.equal(rows[0]!.entity_id, category.id)
    assert.match(rows[0]!.request_id ?? '', /^req_/)
  })

  test('a refused write leaves no row for the change it would have made', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    const storekeeper = await loginAs(app, 'store1')

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/categories',
      headers: authHeader(storekeeper.accessToken),
      payload: { nameAr: 'لحوم' },
    })
    assert.equal(response.statusCode, 403)

    const rows = await appSql<{ count: number }>(
      "SELECT count(*)::int AS count FROM audit_log WHERE action = 'category.created'",
    )
    assert.equal(rows[0]!.count, 0)
  })

  test('a login writes a row and a failed login writes a different one', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'admin1', password: 'wrong-password-here' },
    })

    const rows = await appSql<{ action: string }>(
      'SELECT action FROM audit_log ORDER BY id',
    )
    const actions = rows.map((row) => row.action)

    assert.ok(actions.includes('auth.login_failed'))
    assert.ok(actions.includes('auth.login_succeeded'))
  })
})

describe('the hash chain', () => {
  test('verifies a fresh log', async () => {
    // Three real writes, each of which writes its own audit row.
    for (const nameAr of ['لحوم', 'خضار', 'أجبان']) {
      const created = await app.inject({
        method: 'POST',
        url: '/api/v1/categories',
        headers: authHeader(adminToken),
        payload: { nameAr },
      })
      assert.equal(created.statusCode, 201)
    }

    const result = await verify()
    assert.equal(result.checked, 4) // 3 categories + the login
    assert.equal(result.firstBrokenId, null)
  })

  test('reports the first row that does not add up', async () => {
    await createCategory()
    await createCategory()

    // A forged row: the link to the previous row is right, the row's own hash is
    // not. This is what a hand-edited database looks like.
    const forged = await ownerSql<{ id: string }>(
      `INSERT INTO audit_log
         (occurred_at, actor_user_id, role_at_time, action, entity, entity_id, prev_hash, row_hash)
       SELECT now(), $1::uuid, 'admin', 'forged.action', 'user', $1::text,
              (SELECT row_hash FROM audit_log ORDER BY id DESC LIMIT 1),
              '\\x0011'::bytea
       RETURNING id::text AS id`,
      [adminId],
    )

    const result = await verify()
    assert.equal(result.firstBrokenId, Number(forged[0]!.id))
  })

  test('a log longer than nine rows still verifies as sound', async () => {
    // The ids are selected as text, and a lexicographic order puts 10 between 1
    // and 2: with ten or more rows the check compared rows that are not
    // neighbours and reported a break in a chain that was never touched. Eleven
    // writes put the log past that boundary.
    for (let i = 0; i < 11; i += 1) {
      const created = await app.inject({
        method: 'POST',
        url: '/api/v1/categories',
        headers: authHeader(adminToken),
        payload: { nameAr: `صنف ${i}` },
      })
      assert.equal(created.statusCode, 201)
    }

    const rows = await appSql<{ count: string }>('SELECT count(*)::text AS count FROM audit_log')
    const result = await verify()
    assert.equal(result.firstBrokenId, null)
    assert.equal(result.checked, Number(rows[0]!.count))
  })

  test('verifying an empty log is not an error', async () => {
    // Nothing written yet in this test: the log has only the login row, so use a
    // window in the past to make it empty.
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/audit/verify?from=2000-01-01T00:00:00Z&to=2000-01-02T00:00:00Z',
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.json(), { checked: 0, firstBrokenId: null })
  })
})

describe('the log is append-only', () => {
  test('the application role cannot update it', async () => {
    await createCategory()

    await assert.rejects(
      async () => {
        await appSql("UPDATE audit_log SET action = 'tampered'")
      },
      (error: unknown) => {
        // 42501 is insufficient_privilege: the GRANT in src/db/grants.ts.
        assert.equal((error as { code?: string }).code, '42501')
        return true
      },
    )
  })

  test('the application role cannot delete from it', async () => {
    await createCategory()

    await assert.rejects(
      async () => {
        await appSql('DELETE FROM audit_log')
      },
      (error: unknown) => (error as { code?: string }).code === '42501',
    )
  })

  test('even the owner role is stopped by the trigger', async () => {
    await createCategory()

    await assert.rejects(
      async () => {
        await ownerSql("UPDATE audit_log SET action = 'tampered'")
      },
      (error: unknown) => /append-only table/.test((error as Error).message),
    )
  })

  test('the trigger is present, which is what the API checks at startup', async () => {
    const rows = await ownerSql<{ count: number }>(
      "SELECT count(*)::int AS count FROM pg_trigger WHERE tgname = 'audit_log_append_only'",
    )
    assert.equal(rows[0]!.count, 1)
  })
})

describe('GET /audit', () => {
  test('filters by action and by actor, newest first', async () => {
    for (const nameAr of ['لحوم', 'خضار']) {
      await app.inject({
        method: 'POST',
        url: '/api/v1/categories',
        headers: authHeader(adminToken),
        payload: { nameAr },
      })
    }
    await app.inject({
      method: 'PATCH',
      url: '/api/v1/settings',
      headers: authHeader(adminToken),
      payload: { key: 'approval.cartonThreshold', value: 30 },
    })

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/audit?action=category',
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    const body = response.json() as {
      data: Array<{ action: string; id: string }>
      page: { total: number; page: number }
    }

    assert.equal(body.page.total, 2)
    assert.ok(body.data.every((row) => row.action.startsWith('category.')))

    // Newest first: ids descend.
    const ids = body.data.map((row) => Number(row.id))
    assert.deepEqual([...ids].sort((a, b) => b - a), ids)
  })

  test('pages with page numbers, which is allowed on the audit list', async () => {
    for (const nameAr of ['لحوم', 'خضار', 'أجبان']) {
      await app.inject({
        method: 'POST',
        url: '/api/v1/categories',
        headers: authHeader(adminToken),
        payload: { nameAr },
      })
    }

    const first = await app.inject({
      method: 'GET',
      url: '/api/v1/audit?limit=2&page=1',
      headers: authHeader(adminToken),
    })
    const second = await app.inject({
      method: 'GET',
      url: '/api/v1/audit?limit=2&page=2',
      headers: authHeader(adminToken),
    })

    const firstBody = first.json() as { data: Array<{ id: string }>; page: { hasMore: boolean } }
    const secondBody = second.json() as { data: Array<{ id: string }> }

    assert.equal(firstBody.data.length, 2)
    assert.equal(firstBody.page.hasMore, true)
    assert.ok(secondBody.data.length >= 1)

    const firstIds = firstBody.data.map((row) => row.id)
    for (const row of secondBody.data) {
      assert.ok(!firstIds.includes(row.id))
    }
  })

  test('a to date with no time on it reaches the end of that day', async () => {
    // The screen's default period ends today. A bare date used to mean midnight
    // at the start of today, so everything that happened today was missing from
    // the log the admin was reading.
    await app.inject({
      method: 'POST',
      url: '/api/v1/categories',
      headers: authHeader(adminToken),
      payload: { nameAr: 'لحوم' },
    })

    const today = new Date().toISOString().slice(0, 10)
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/audit?from=${today}&to=${today}`,
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    const body = response.json() as { data: Array<{ action: string }>; page: { total: number } }
    assert.ok(body.page.total >= 1, 'the row written today is inside a period that ends today')
    assert.ok(body.data.some((row) => row.action === 'category.created'))
  })

  test('a malformed date filter is a 422', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/audit?from=yesterday',
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 422)
  })
})
