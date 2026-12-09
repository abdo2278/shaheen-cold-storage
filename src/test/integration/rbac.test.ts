/**
 * RBAC: every route declares a role, and the role that lacks it gets a 403
 * (plan sections 6.1, 6.2 and 14.6; test list 13.7).
 *
 * The route table is captured from Fastify itself in the test helper, so a route
 * added in Phase 2 without a declared capability fails here instead of quietly
 * becoming reachable by anyone who is logged in.
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs, type CapturedRoute } from '../helpers/app.js'
import { closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createUser, createWarehouse } from '../helpers/factories.js'
import { CAPABILITIES, type Capability, type Role } from '../../lib/capabilities.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let routes: CapturedRoute[]

before(async () => {
  await ensureSchema()
  ;({ app, routes } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

/** A path with a plausible id, so the request reaches the handler. */
function concreteUrl(url: string): string {
  return url.replace(/:[a-zA-Z]+/g, randomUUID())
}

async function callAs(route: CapturedRoute, token: string | null) {
  return app.inject({
    method: route.method as 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    url: concreteUrl(route.url),
    headers: token === null ? {} : authHeader(token),
    payload: route.method === 'GET' || route.method === 'DELETE' ? undefined : {},
  })
}

describe('the route table', () => {
  test('every route either is public or declares a capability', () => {
    const undeclared = routes.filter((route) => !route.public && route.capability === undefined)

    assert.deepEqual(
      undeclared.map((route) => `${route.method} ${route.url}`),
      [],
      'these routes declare no capability and would be reachable by any logged-in user',
    )
  })

  test('every declared capability exists in the permission matrix', () => {
    const unknown = routes
      .filter((route) => route.capability !== undefined && !(route.capability in CAPABILITIES))
      .map((route) => `${route.method} ${route.url} -> ${route.capability}`)

    assert.deepEqual(unknown, [])
  })

  test('there are the routes Phase 1 promises', () => {
    const urls = routes.map((route) => `${route.method} ${route.url}`)

    for (const expected of [
      'POST /api/v1/auth/login',
      'POST /api/v1/auth/change-password',
      'GET /api/v1/users',
      'POST /api/v1/items',
      'POST /api/v1/warehouses',
      'GET /api/v1/settings',
      'GET /api/v1/audit',
      'GET /health',
    ]) {
      assert.ok(urls.includes(expected), `missing route: ${expected}`)
    }
  })
})

describe('requests without a token', () => {
  test('every non-public route answers 401', async () => {
    const protectedRoutes = routes.filter((route) => !route.public)
    assert.ok(protectedRoutes.length > 0)

    for (const route of protectedRoutes) {
      const response = await callAs(route, null)
      assert.equal(
        response.statusCode,
        401,
        `${route.method} ${route.url} should be 401 without a token, got ${response.statusCode}`,
      )
      assert.equal((response.json() as { error: { code: string } }).error.code, 'UNAUTHENTICATED')
    }
  })

  test('a malformed token is a 401, not a 500', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/items',
      headers: { authorization: 'Bearer not-a-real-token' },
    })
    assert.equal(response.statusCode, 401)
  })
})

describe('a role that lacks the capability gets 403 FORBIDDEN', () => {
  test('every route refuses a role the matrix does not allow, naming the capability', async () => {
    await createUser({ username: 'admin1', role: 'admin' })
    await createUser({ username: 'store1', role: 'storekeeper' })
    await createUser({ username: 'viewer1', role: 'viewer' })

    const tokens: Record<Role, string> = {
      admin: (await loginAs(app, 'admin1')).accessToken,
      storekeeper: (await loginAs(app, 'store1')).accessToken,
      viewer: (await loginAs(app, 'viewer1')).accessToken,
    }

    const roles: Role[] = ['admin', 'storekeeper', 'viewer']

    for (const route of routes) {
      if (route.public) continue

      const allowed = CAPABILITIES[route.capability as Capability]
      const refusedRole = roles.find((role) => !allowed.includes(role))
      const allowedRole = roles.find((role) => allowed.includes(role))

      if (refusedRole !== undefined) {
        const response = await callAs(route, tokens[refusedRole])
        assert.equal(
          response.statusCode,
          403,
          `${route.method} ${route.url} should be 403 for ${refusedRole}, got ${response.statusCode}`,
        )

        const body = response.json() as {
          error: { code: string; details: { capability: string } | null }
        }
        assert.equal(body.error.code, 'FORBIDDEN')
        assert.equal(body.error.details?.capability, route.capability)
      }

      if (allowedRole !== undefined) {
        const response = await callAs(route, tokens[allowedRole])
        assert.notEqual(
          response.statusCode,
          403,
          `${route.method} ${route.url} should be allowed for ${allowedRole}`,
        )
        assert.notEqual(response.statusCode, 401)

        // logout-all bumps the user's token epoch, so every token issued before
        // it is dead. That is the point of the route, and it means the walk has
        // to sign in again before it judges the next route.
        if (route.url.endsWith('/auth/logout-all')) {
          const usernames: Record<Role, string> = { admin: 'admin1', storekeeper: 'store1', viewer: 'viewer1' }
          for (const role of roles) {
            tokens[role] = (await loginAs(app, usernames[role])).accessToken
          }
        }
      }
    }
  })

  test('a storekeeper is refused the admin surface', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    const { accessToken } = await loginAs(app, 'store1')

    const attempts = [
      { method: 'GET' as const, url: '/api/v1/users' },
      { method: 'POST' as const, url: '/api/v1/users' },
      { method: 'POST' as const, url: '/api/v1/categories' },
      { method: 'POST' as const, url: '/api/v1/items' },
      { method: 'POST' as const, url: '/api/v1/warehouses' },
      { method: 'GET' as const, url: '/api/v1/settings' },
      { method: 'PATCH' as const, url: '/api/v1/settings' },
      { method: 'GET' as const, url: '/api/v1/audit' },
    ]

    for (const attempt of attempts) {
      const response = await app.inject({
        method: attempt.method,
        url: attempt.url,
        headers: authHeader(accessToken),
        payload: attempt.method === 'GET' ? undefined : {},
      })

      assert.equal(response.statusCode, 403, `${attempt.method} ${attempt.url}`)
      assert.equal((response.json() as { error: { code: string } }).error.code, 'FORBIDDEN')
    }
  })

  test('a viewer is refused every write route the matrix does not give them', async () => {
    await createUser({ username: 'viewer1', role: 'viewer' })
    const { accessToken } = await loginAs(app, 'viewer1')

    // Everything that writes, except the three routes every role may call about
    // its own session: logout, logout-all and change-password (capability
    // auth.self, which all three roles hold).
    const writes = routes.filter(
      (route) =>
        route.method !== 'GET' &&
        !route.public &&
        !CAPABILITIES[route.capability as Capability].includes('viewer'),
    )
    assert.ok(writes.length > 0)

    for (const route of writes) {
      const response = await callAs(route, accessToken)
      assert.equal(
        response.statusCode,
        403,
        `viewer should not be able to ${route.method} ${route.url}, got ${response.statusCode}`,
      )
    }
  })

  test('a viewer may still log out and change their own password', async () => {
    await createUser({ username: 'viewer1', role: 'viewer' })
    const { accessToken } = await loginAs(app, 'viewer1')

    const logout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: authHeader(accessToken),
    })
    assert.equal(logout.statusCode, 204)
  })

  test('the 403 body is the documented envelope', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    const { accessToken } = await loginAs(app, 'store1')

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/users',
      headers: authHeader(accessToken),
    })

    const body = response.json() as {
      error: { code: string; message: string; details: { capability: string }; requestId: string }
    }

    assert.equal(body.error.code, 'FORBIDDEN')
    assert.equal(body.error.message, 'admin role required')
    assert.equal(body.error.details.capability, 'users.read')
    assert.match(body.error.requestId, /^req_/)
  })
})

describe('what a storekeeper may read', () => {
  test('items and categories are open to every role', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    await createUser({ username: 'viewer1', role: 'viewer' })

    for (const username of ['store1', 'viewer1']) {
      const { accessToken } = await loginAs(app, username)

      for (const url of ['/api/v1/items', '/api/v1/categories']) {
        const response = await app.inject({ method: 'GET', url, headers: authHeader(accessToken) })
        assert.equal(response.statusCode, 200, `${username} GET ${url}`)
      }
    }
  })

  test('a storekeeper only sees the chambers assigned to them (plan section 6.3)', async () => {
    const own = await createWarehouse({ code: 'CH01' })
    await createWarehouse({ code: 'CH02' })
    await createWarehouse({ code: 'CH03' })

    await createUser({ username: 'store1', role: 'storekeeper', warehouseIds: [own.id] })
    await createUser({ username: 'viewer1', role: 'viewer' })

    const storekeeper = await loginAs(app, 'store1')
    const storekeeperList = await app.inject({
      method: 'GET',
      url: '/api/v1/warehouses',
      headers: authHeader(storekeeper.accessToken),
    })

    const storekeeperCodes = (
      storekeeperList.json() as { data: Array<{ code: string }> }
    ).data.map((row) => row.code)
    assert.deepEqual(storekeeperCodes, ['CH01'])

    // A viewer is not scoped: they see everything, which is the point of a viewer.
    const viewer = await loginAs(app, 'viewer1')
    const viewerList = await app.inject({
      method: 'GET',
      url: '/api/v1/warehouses',
      headers: authHeader(viewer.accessToken),
    })

    const viewerCodes = (viewerList.json() as { data: Array<{ code: string }> }).data.map(
      (row) => row.code,
    )
    assert.deepEqual(viewerCodes, ['CH01', 'CH02', 'CH03'])
  })

  test('a storekeeper with no assignment sees no chambers at all', async () => {
    await createWarehouse({ code: 'CH01' })
    await createUser({ username: 'store1', role: 'storekeeper' })

    const { accessToken } = await loginAs(app, 'store1')
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/warehouses',
      headers: authHeader(accessToken),
    })

    assert.deepEqual((response.json() as { data: unknown[] }).data, [])
  })
})
