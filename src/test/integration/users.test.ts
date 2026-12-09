/**
 * User management (plan sections 7.5 and 6.7, table 38).
 *
 * The two rules that carry the most weight: the last active admin cannot be
 * removed, and a role change or a deactivation invalidates tokens that are
 * already out there.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs, TEST_PASSWORD } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createUser, createWarehouse } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  await createUser({ username: 'admin1', role: 'admin' })
  adminToken = (await loginAs(app, 'admin1')).accessToken
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('POST /users', () => {
  test('creates a user, generates a temporary password and forces a change', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/users',
      headers: authHeader(adminToken),
      payload: { username: 'store1', fullName: 'Mahmoud Saleh', role: 'storekeeper' },
    })

    assert.equal(response.statusCode, 201)
    assert.match(response.headers.location as string, /^\/api\/v1\/users\//)

    const body = response.json() as {
      user: { id: string; username: string; role: string; mustChangePassword: boolean }
      temporaryPassword: string
    }

    assert.equal(body.user.username, 'store1')
    assert.equal(body.user.role, 'storekeeper')
    assert.equal(body.user.mustChangePassword, true)
    assert.equal(typeof body.temporaryPassword, 'string')

    // The generated password really works, and really has to be changed.
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'store1', password: body.temporaryPassword },
    })
    assert.equal(login.statusCode, 200)
    assert.equal((login.json() as { mustChangePassword: boolean }).mustChangePassword, true)
  })

  test('assigns chambers to a storekeeper', async () => {
    const chamber = await createWarehouse({ code: 'CH03' })

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/users',
      headers: authHeader(adminToken),
      payload: {
        username: 'store1',
        fullName: 'Mahmoud Saleh',
        role: 'storekeeper',
        warehouseIds: [chamber.id],
      },
    })

    const body = response.json() as { user: { warehouses: Array<{ code: string }> } }
    assert.deepEqual(
      body.user.warehouses.map((warehouse) => warehouse.code),
      ['CH03'],
    )
  })

  test('a taken username is 409 USERNAME_TAKEN', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/users',
      headers: authHeader(adminToken),
      payload: { username: 'store1', fullName: 'Someone Else', role: 'viewer' },
    })

    assert.equal(response.statusCode, 409)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'USERNAME_TAKEN')
  })

  test('a weak temporary password is refused with 422', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/users',
      headers: authHeader(adminToken),
      payload: {
        username: 'store1',
        fullName: 'Mahmoud Saleh',
        role: 'storekeeper',
        temporaryPassword: '123456',
      },
    })

    assert.equal(response.statusCode, 422)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'WEAK_PASSWORD')
  })

  test('chambers on a non-storekeeper are refused', async () => {
    const chamber = await createWarehouse({ code: 'CH03' })

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/users',
      headers: authHeader(adminToken),
      payload: {
        username: 'viewer1',
        fullName: 'Nadia',
        role: 'viewer',
        warehouseIds: [chamber.id],
      },
    })

    assert.equal(response.statusCode, 422)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'VALIDATION_FAILED')
  })

  test('an unknown chamber id is refused with a field error', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/users',
      headers: authHeader(adminToken),
      payload: {
        username: 'store1',
        fullName: 'Mahmoud Saleh',
        role: 'storekeeper',
        warehouseIds: ['00000000-0000-4000-8000-000000000000'],
      },
    })

    assert.equal(response.statusCode, 422)
    const body = response.json() as { error: { details: { fields: Array<{ path: string }> } } }
    assert.equal(body.error.details.fields[0]!.path, 'warehouseIds')
  })

  test('writes an audit row without the password hash', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/users',
      headers: authHeader(adminToken),
      payload: { username: 'store1', fullName: 'Mahmoud Saleh', role: 'storekeeper' },
    })

    const rows = await appSql<{ action: string; after_json: unknown }>(
      "SELECT action, after_json FROM audit_log WHERE action = 'user.created'",
    )

    assert.equal(rows.length, 1)
    assert.doesNotMatch(JSON.stringify(rows[0]!.after_json), /argon2|password/i)
  })
})

describe('GET /users', () => {
  test('lists users with their chambers and filters by role', async () => {
    const chamber = await createWarehouse({ code: 'CH01' })
    await createUser({ username: 'store1', role: 'storekeeper', warehouseIds: [chamber.id] })
    await createUser({ username: 'viewer1', role: 'viewer' })

    const all = await app.inject({
      method: 'GET',
      url: '/api/v1/users',
      headers: authHeader(adminToken),
    })
    assert.equal((all.json() as { data: unknown[] }).data.length, 3)

    const storekeepers = await app.inject({
      method: 'GET',
      url: '/api/v1/users?role=storekeeper',
      headers: authHeader(adminToken),
    })
    const body = storekeepers.json() as { data: Array<{ username: string; warehouses: unknown[] }> }
    assert.equal(body.data.length, 1)
    assert.equal(body.data[0]!.username, 'store1')
    assert.equal(body.data[0]!.warehouses.length, 1)
  })

  test('search matches the username and the full name', async () => {
    await createUser({ username: 'store1', role: 'storekeeper', fullName: 'Mahmoud Saleh' })

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/users?search=mahmoud',
      headers: authHeader(adminToken),
    })

    const body = response.json() as { data: Array<{ username: string }> }
    assert.equal(body.data.length, 1)
    assert.equal(body.data[0]!.username, 'store1')
  })

  test('pages with a cursor', async () => {
    for (const name of ['user1', 'user2', 'user3']) {
      await createUser({ username: name, role: 'viewer' })
    }

    const first = await app.inject({
      method: 'GET',
      url: '/api/v1/users?limit=2',
      headers: authHeader(adminToken),
    })
    const firstBody = first.json() as {
      data: Array<{ username: string }>
      page: { nextCursor: string | null; hasMore: boolean }
    }

    assert.equal(firstBody.data.length, 2)
    assert.equal(firstBody.page.hasMore, true)

    const second = await app.inject({
      method: 'GET',
      url: `/api/v1/users?limit=2&cursor=${firstBody.page.nextCursor}`,
      headers: authHeader(adminToken),
    })
    const secondBody = second.json() as { data: Array<{ username: string }> }

    // No row appears on both pages.
    const firstNames = firstBody.data.map((row) => row.username)
    for (const row of secondBody.data) {
      assert.ok(!firstNames.includes(row.username))
    }
  })

  test('pages by page number with the true count', async () => {
    for (const name of ['puser1', 'puser2', 'puser3']) {
      await createUser({ username: name, role: 'viewer' })
    }

    const first = await app.inject({
      method: 'GET',
      url: '/api/v1/users?limit=2&page=1',
      headers: authHeader(adminToken),
    })
    const second = await app.inject({
      method: 'GET',
      url: '/api/v1/users?limit=2&page=2',
      headers: authHeader(adminToken),
    })

    const firstBody = first.json() as {
      data: Array<{ username: string }>
      page: { total: number; hasMore: boolean; page: number }
    }
    const secondBody = second.json() as { data: Array<{ username: string }>; page: { total: number } }

    assert.equal(first.statusCode, 200)
    // Four accounts: admin1 plus the three viewers.
    assert.equal(firstBody.page.total, 4)
    assert.equal(firstBody.page.page, 1)
    assert.equal(firstBody.page.hasMore, true)
    assert.equal(firstBody.data.length, 2)
    assert.equal(secondBody.page.total, 4)

    const firstNames = firstBody.data.map((row) => row.username)
    for (const row of secondBody.data) assert.ok(!firstNames.includes(row.username))
  })

  test('an unknown query parameter is a 422, not a silently ignored typo', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/users?roll=admin',
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 422)
  })
})

describe('PATCH /users/:id', () => {
  test('renames a user and audits the before and after', async () => {
    const user = await createUser({ username: 'store1', role: 'storekeeper', fullName: 'Old Name' })

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${user.id}`,
      headers: authHeader(adminToken),
      payload: { fullName: 'Mahmoud Saleh' },
    })

    assert.equal(response.statusCode, 200)
    assert.equal((response.json() as { fullName: string }).fullName, 'Mahmoud Saleh')

    const rows = await appSql<{ before_json: { fullName: string }; after_json: { fullName: string } }>(
      "SELECT before_json, after_json FROM audit_log WHERE action = 'user.updated'",
    )
    assert.equal(rows[0]!.before_json.fullName, 'Old Name')
    assert.equal(rows[0]!.after_json.fullName, 'Mahmoud Saleh')
  })

  test('a role change invalidates the token that carries the old role', async () => {
    const user = await createUser({ username: 'store1', role: 'storekeeper' })
    const session = await loginAs(app, 'store1')

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${user.id}`,
      headers: authHeader(adminToken),
      payload: { role: 'viewer' },
    })
    assert.equal(response.statusCode, 200)

    const afterChange = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: authHeader(session.accessToken),
    })
    assert.equal(afterChange.statusCode, 401)
  })

  test('the last active admin cannot be demoted', async () => {
    const admin = await createUser({ username: 'admin2', role: 'admin' })

    // admin1 is the only other admin, so demoting admin2 is allowed...
    const allowed = await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${admin.id}`,
      headers: authHeader(adminToken),
      payload: { role: 'viewer' },
    })
    assert.equal(allowed.statusCode, 200)

    // ...but now admin1 is the last one, and cannot demote itself.
    const me = await appSql<{ id: string }>("SELECT id FROM users WHERE username = 'admin1'")
    const refused = await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${me[0]!.id}`,
      headers: authHeader(adminToken),
      payload: { role: 'viewer' },
    })

    assert.equal(refused.statusCode, 409)
    assert.equal((refused.json() as { error: { code: string } }).error.code, 'LAST_ADMIN')
  })
})

describe('deactivation (plan section 6.7)', () => {
  test('deactivates, keeps the row and revokes the sessions', async () => {
    const user = await createUser({ username: 'store1', role: 'storekeeper' })
    const session = await loginAs(app, 'store1')

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/users/${user.id}/deactivate`,
      headers: authHeader(adminToken),
      payload: { reason: 'left the company' },
    })

    assert.equal(response.statusCode, 200)
    const body = response.json() as { isActive: boolean }
    assert.equal(body.isActive, false)

    // The row is still there.
    const rows = await appSql<{ count: number }>('SELECT count(*)::int AS count FROM users WHERE id = $1', [
      user.id,
    ])
    assert.equal(rows[0]!.count, 1)

    // The live token is dead and the refresh cookie is dead.
    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: authHeader(session.accessToken),
    })
    assert.equal(me.statusCode, 401)

    const refresh = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { shaheen_refresh: session.refreshCookie! },
    })
    assert.equal(refresh.statusCode, 401)
  })

  test('the reason is on the audit row', async () => {
    const user = await createUser({ username: 'store1', role: 'storekeeper' })

    await app.inject({
      method: 'POST',
      url: `/api/v1/users/${user.id}/deactivate`,
      headers: authHeader(adminToken),
      payload: { reason: 'left the company' },
    })

    const rows = await appSql<{ after_json: { reason: string } }>(
      "SELECT after_json FROM audit_log WHERE action = 'user.deactivated'",
    )
    assert.equal(rows[0]!.after_json.reason, 'left the company')
  })

  test('the last active admin cannot be deactivated', async () => {
    const me = await appSql<{ id: string }>("SELECT id FROM users WHERE username = 'admin1'")

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/users/${me[0]!.id}/deactivate`,
      headers: authHeader(adminToken),
      payload: { reason: 'testing' },
    })

    assert.equal(response.statusCode, 409)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'LAST_ADMIN')
  })

  test('reactivation lets the user log in again', async () => {
    const user = await createUser({ username: 'store1', role: 'storekeeper', isActive: false })

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/users/${user.id}/reactivate`,
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    assert.equal((response.json() as { isActive: boolean }).isActive, true)

    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'store1', password: TEST_PASSWORD },
    })
    assert.equal(login.statusCode, 200)
  })
})

describe('POST /users/:id/reset-password', () => {
  test('returns a new temporary password and forces a change', async () => {
    const user = await createUser({ username: 'store1', role: 'storekeeper' })

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/users/${user.id}/reset-password`,
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    const { temporaryPassword } = response.json() as { temporaryPassword: string }
    assert.equal(typeof temporaryPassword, 'string')

    // The old password no longer works, the new one does and must be changed.
    const oldLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'store1', password: TEST_PASSWORD },
    })
    assert.equal(oldLogin.statusCode, 401)

    const newLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'store1', password: temporaryPassword },
    })
    assert.equal(newLogin.statusCode, 200)
    assert.equal((newLogin.json() as { mustChangePassword: boolean }).mustChangePassword, true)
  })

  test('the admin can type the password, and the open session ends at once', async () => {
    const user = await createUser({ username: 'store1', role: 'storekeeper' })
    const session = await loginAs(app, 'store1')

    // The session works before the reset.
    const before = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: authHeader(session.accessToken),
    })
    assert.equal(before.statusCode, 200)

    const typed = 'Anbar-2026-Shift'
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/users/${user.id}/reset-password`,
      headers: authHeader(adminToken),
      payload: { temporaryPassword: typed },
    })
    assert.equal(response.statusCode, 200)
    // The server hands back exactly what the admin typed: nothing is rewritten.
    assert.equal((response.json() as { temporaryPassword: string }).temporaryPassword, typed)

    // The access token already issued is refused on its very next request, and
    // the typed password is the one that now works and must be changed.
    const after = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: authHeader(session.accessToken),
    })
    assert.equal(after.statusCode, 401)

    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'store1', password: typed },
    })
    assert.equal(login.statusCode, 200)
    assert.equal((login.json() as { mustChangePassword: boolean }).mustChangePassword, true)
  })

  test('a typed password still has to pass the rules', async () => {
    const user = await createUser({ username: 'store1', role: 'storekeeper' })
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/users/${user.id}/reset-password`,
      headers: authHeader(adminToken),
      payload: { temporaryPassword: 'store1' },
    })
    assert.equal(response.statusCode, 422)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'WEAK_PASSWORD')
  })
})

describe('GET /users/:id/activity', () => {
  test('reports the last login and the counts, counted from the audit log', async () => {
    const user = await createUser({ username: 'store1', role: 'storekeeper' })
    await loginAs(app, 'store1')

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/users/${user.id}/activity`,
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    const body = response.json() as {
      movements: number
      approvals: number
      lastSeenAt: string | null
      lastLoginAt: string | null
    }
    assert.equal(body.movements, 0)
    assert.equal(body.approvals, 0)
    assert.ok(body.lastLoginAt !== null)
    // آخر نشاط comes from the account row, written at sign-in, so a brand new
    // session already has it.
    assert.ok(body.lastSeenAt !== null)
    assert.ok(Date.now() - new Date(body.lastSeenAt!).getTime() < 120_000)
  })

  test('an unknown user id is a 404', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/users/00000000-0000-4000-8000-000000000000',
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 404)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'NOT_FOUND')
  })
})
