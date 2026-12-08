/**
 * Phase 1 exit criteria (plan section 14.2, the Phase 1 row):
 *
 *   "Admin creates users, items and chambers; storekeeper is forced to change
 *    password; 403 tests pass."
 *
 * The other test files check each piece. This one walks the three sentences as
 * they were written, in order, through the HTTP API, so the phase's own
 * definition of done has one test that either passes or does not.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createUser } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('Phase 1 exit criteria', () => {
  test('an admin creates a chamber, a category, an item and a storekeeper', async () => {
    // The first admin is created by the create-admin script, not by the API
    // (there is no public sign-up), so the test starts from that account.
    await createUser({ username: 'admin1', role: 'admin' })
    const admin = await loginAs(app, 'admin1')

    const chamber = await app.inject({
      method: 'POST',
      url: '/api/v1/warehouses',
      headers: authHeader(admin.accessToken),
      payload: { code: 'CH01', nameAr: 'عنبر 1', nameEn: 'Chamber 1', sortOrder: 1 },
    })
    assert.equal(chamber.statusCode, 201)

    const category = await app.inject({
      method: 'POST',
      url: '/api/v1/categories',
      headers: authHeader(admin.accessToken),
      payload: { nameAr: 'لحوم', nameEn: 'Meat', sortOrder: 1 },
    })
    assert.equal(category.statusCode, 201)

    const item = await app.inject({
      method: 'POST',
      url: '/api/v1/items',
      headers: authHeader(admin.accessToken),
      payload: {
        code: 'BEEF-LIVER-01',
        nameAr: 'كبد بقري',
        nameEn: 'Frozen beef liver',
        categoryId: (category.json() as { id: string }).id,
        shelfLifeMonths: 12,
      },
    })
    assert.equal(item.statusCode, 201)

    const storekeeper = await app.inject({
      method: 'POST',
      url: '/api/v1/users',
      headers: authHeader(admin.accessToken),
      payload: {
        username: 'mahmoud',
        fullName: 'Mahmoud Saleh',
        role: 'storekeeper',
        warehouseIds: [(chamber.json() as { id: string }).id],
      },
    })
    assert.equal(storekeeper.statusCode, 201)

    // All four are readable back.
    const items = await app.inject({
      method: 'GET',
      url: '/api/v1/items',
      headers: authHeader(admin.accessToken),
    })
    assert.equal((items.json() as { data: unknown[] }).data.length, 1)

    const chambers = await app.inject({
      method: 'GET',
      url: '/api/v1/warehouses',
      headers: authHeader(admin.accessToken),
    })
    assert.equal((chambers.json() as { data: unknown[] }).data.length, 1)

    const users = await app.inject({
      method: 'GET',
      url: '/api/v1/users?role=storekeeper',
      headers: authHeader(admin.accessToken),
    })
    assert.equal((users.json() as { data: unknown[] }).data.length, 1)
  })

  test('a storekeeper is forced to change the password on first login', async () => {
    await createUser({ username: 'admin1', role: 'admin' })
    const admin = await loginAs(app, 'admin1')

    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/users',
      headers: authHeader(admin.accessToken),
      payload: { username: 'mahmoud', fullName: 'Mahmoud Saleh', role: 'storekeeper' },
    })
    const { temporaryPassword } = created.json() as { temporaryPassword: string }

    // First login with the temporary password: the account works, but nothing
    // else does until the password changes.
    const firstLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'mahmoud', password: temporaryPassword },
    })
    assert.equal(firstLogin.statusCode, 200)
    assert.equal((firstLogin.json() as { mustChangePassword: boolean }).mustChangePassword, true)

    const firstToken = (firstLogin.json() as { accessToken: string }).accessToken
    const blocked = await app.inject({
      method: 'GET',
      url: '/api/v1/items',
      headers: authHeader(firstToken),
    })
    assert.equal(blocked.statusCode, 403)
    assert.equal((blocked.json() as { error: { code: string } }).error.code, 'PASSWORD_CHANGE_REQUIRED')

    // The one route that is reachable does its job.
    const changed = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: authHeader(firstToken),
      payload: { currentPassword: temporaryPassword, newPassword: 'the-cold-room-2026' },
    })
    assert.equal(changed.statusCode, 204)

    // From then on the account behaves normally.
    const secondLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'mahmoud', password: 'the-cold-room-2026' },
    })
    assert.equal(secondLogin.statusCode, 200)
    assert.equal((secondLogin.json() as { mustChangePassword: boolean }).mustChangePassword, false)

    const allowed = await app.inject({
      method: 'GET',
      url: '/api/v1/items',
      headers: authHeader((secondLogin.json() as { accessToken: string }).accessToken),
    })
    assert.equal(allowed.statusCode, 200)
  })

  test('the 403 tests pass: a storekeeper cannot reach the admin surface', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    const storekeeper = await loginAs(app, 'store1')

    const adminOnly = [
      { method: 'GET' as const, url: '/api/v1/users', payload: undefined },
      { method: 'POST' as const, url: '/api/v1/users', payload: {} },
      { method: 'POST' as const, url: '/api/v1/items', payload: {} },
      { method: 'POST' as const, url: '/api/v1/warehouses', payload: {} },
      { method: 'POST' as const, url: '/api/v1/categories', payload: {} },
      { method: 'GET' as const, url: '/api/v1/settings', payload: undefined },
      { method: 'GET' as const, url: '/api/v1/audit', payload: undefined },
    ]

    for (const request of adminOnly) {
      const response = await app.inject({
        method: request.method,
        url: request.url,
        headers: authHeader(storekeeper.accessToken),
        payload: request.payload,
      })

      assert.equal(response.statusCode, 403, `${request.method} ${request.url}`)
      const body = response.json() as { error: { code: string; details: { capability: string } } }
      assert.equal(body.error.code, 'FORBIDDEN')
      assert.equal(typeof body.error.details.capability, 'string')
    }
  })
})
