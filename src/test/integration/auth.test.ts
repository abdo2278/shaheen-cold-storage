/**
 * Authentication: login, lockout, the forced password change, token rotation and
 * revocation (plan sections 6.4 and 6.5, tables 32 and 37).
 *
 * These tests go through the real HTTP surface with app.inject, so the cookie,
 * the token and the audit row are all exercised the way the phone exercises them.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs, TEST_PASSWORD } from '../helpers/app.js'
import { closeTestPools, ensureSchema, resetDatabase, appSql } from '../helpers/db.js'
import { createUser, createWarehouse } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'
import { env } from '../../config/env.js'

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

async function loginRequest(username: string, password: string) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { username, password },
  })
}

describe('POST /auth/login', () => {
  test('returns an access token, the user and a refresh cookie', async () => {
    await createUser({ username: 'admin1', role: 'admin' })

    const response = await loginRequest('admin1', TEST_PASSWORD)
    assert.equal(response.statusCode, 200)

    const body = response.json() as {
      accessToken: string
      expiresIn: number
      user: { username: string; role: string }
      mustChangePassword: boolean
    }

    assert.equal(typeof body.accessToken, 'string')
    assert.equal(body.expiresIn, 900)
    assert.equal(body.user.username, 'admin1')
    assert.equal(body.mustChangePassword, false)

    const setCookie = response.headers['set-cookie']
    const cookie = Array.isArray(setCookie) ? setCookie[0]! : String(setCookie)
    assert.match(cookie, /shaheen_refresh=/)
    assert.match(cookie, /HttpOnly/)
    assert.match(cookie, /SameSite=Strict/)
    assert.match(cookie, /Path=\/api\/v1\/auth/)
  })

  test('a wrong password is 401 INVALID_CREDENTIALS', async () => {
    await createUser({ username: 'admin1', role: 'admin' })

    const response = await loginRequest('admin1', 'wrong-password-here')
    assert.equal(response.statusCode, 401)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'INVALID_CREDENTIALS')
  })

  test('an unknown username gives the same answer as a wrong password', async () => {
    const response = await loginRequest('nobody', 'wrong-password-here')
    assert.equal(response.statusCode, 401)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'INVALID_CREDENTIALS')
  })

  test('the username is matched case-insensitively', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })

    const response = await loginRequest('STORE1', TEST_PASSWORD)
    assert.equal(response.statusCode, 200)
  })

  test('a deactivated account cannot log in', async () => {
    await createUser({ username: 'gone1', role: 'storekeeper', isActive: false })

    const response = await loginRequest('gone1', TEST_PASSWORD)
    assert.equal(response.statusCode, 401)
  })

  test('a successful login writes an audit row', async () => {
    const user = await createUser({ username: 'admin1', role: 'admin' })
    await loginRequest('admin1', TEST_PASSWORD)

    const rows = await appSql<{ action: string }>(
      "SELECT action FROM audit_log WHERE actor_user_id = $1 AND action = 'auth.login_succeeded'",
      [user.id],
    )
    assert.equal(rows.length, 1)
  })
})

describe('lockout after five failures (plan section 6.4)', () => {
  test('the fifth failure locks the account, says until when, and says why', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })

    for (let attempt = 1; attempt <= 4; attempt++) {
      const response = await loginRequest('store1', 'wrong-password-here')
      assert.equal(response.statusCode, 401)
    }

    const fifth = await loginRequest('store1', 'wrong-password-here')
    assert.equal(fifth.statusCode, 423)

    const body = fifth.json() as { error: { code: string; details: { lockedUntil: string; attempts: number } } }
    assert.equal(body.error.code, 'ACCOUNT_LOCKED')
    assert.ok(new Date(body.error.details.lockedUntil).getTime() > Date.now())
    // The count is the why: the sign-in screen shows it, and so does the bell.
    assert.equal(body.error.details.attempts, 5)
  })

  test('the correct password is refused while the account is locked', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })

    for (let attempt = 1; attempt <= 5; attempt++) {
      await loginRequest('store1', 'wrong-password-here')
    }

    const response = await loginRequest('store1', TEST_PASSWORD)
    assert.equal(response.statusCode, 423)
    // A locked account answers with the same details however it is asked.
    const body = response.json() as { error: { details: { attempts: number; lockedUntil: string } } }
    assert.equal(body.error.details.attempts, 5)
    assert.ok(new Date(body.error.details.lockedUntil).getTime() > Date.now())
  })

  test('every failure is written to the audit log', async () => {
    const user = await createUser({ username: 'store1', role: 'storekeeper' })

    for (let attempt = 1; attempt <= 3; attempt++) {
      await loginRequest('store1', 'wrong-password-here')
    }

    const rows = await appSql<{ count: number }>(
      "SELECT count(*)::int AS count FROM audit_log WHERE actor_user_id = $1 AND action = 'auth.login_failed'",
      [user.id],
    )
    assert.equal(rows[0]!.count, 3)
  })

  test('a successful login clears the failure counter', async () => {
    const user = await createUser({ username: 'store1', role: 'storekeeper' })

    for (let attempt = 1; attempt <= 4; attempt++) {
      await loginRequest('store1', 'wrong-password-here')
    }
    assert.equal((await loginRequest('store1', TEST_PASSWORD)).statusCode, 200)

    const rows = await appSql<{ failed_attempts: number; locked_until: Date | null }>(
      'SELECT failed_attempts, locked_until FROM users WHERE id = $1',
      [user.id],
    )
    assert.equal(rows[0]!.failed_attempts, 0)
    assert.equal(rows[0]!.locked_until, null)

    // Four more failures must not lock it: the counter started from zero again.
    for (let attempt = 1; attempt <= 4; attempt++) {
      assert.equal((await loginRequest('store1', 'wrong-password-here')).statusCode, 401)
    }
  })
})

describe('the forced password change (plan section 6.4)', () => {
  test('a user with a temporary password can reach nothing but the change route', async () => {
    await createUser({ username: 'store1', role: 'storekeeper', mustChangePassword: true })

    const response = await loginRequest('store1', TEST_PASSWORD)
    assert.equal(response.statusCode, 200)
    assert.equal((response.json() as { mustChangePassword: boolean }).mustChangePassword, true)

    const { accessToken } = response.json() as { accessToken: string }

    const blocked = await app.inject({
      method: 'GET',
      url: '/api/v1/items',
      headers: authHeader(accessToken),
    })
    assert.equal(blocked.statusCode, 403)
    assert.equal((blocked.json() as { error: { code: string } }).error.code, 'PASSWORD_CHANGE_REQUIRED')
  })

  test('changing the password clears the flag and lets the user in', async () => {
    await createUser({ username: 'store1', role: 'storekeeper', mustChangePassword: true })
    const { accessToken } = (await loginRequest('store1', TEST_PASSWORD)).json() as {
      accessToken: string
    }

    const changed = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: authHeader(accessToken),
      payload: { currentPassword: TEST_PASSWORD, newPassword: 'a-brand-new-password' },
    })
    assert.equal(changed.statusCode, 200)

    const second = await loginRequest('store1', 'a-brand-new-password')
    assert.equal(second.statusCode, 200)
    assert.equal((second.json() as { mustChangePassword: boolean }).mustChangePassword, false)

    const token = (second.json() as { accessToken: string }).accessToken
    const items = await app.inject({ method: 'GET', url: '/api/v1/items', headers: authHeader(token) })
    assert.equal(items.statusCode, 200)
  })

  test('the old access token stops working, because the epoch moved', async () => {
    await createUser({ username: 'store1', role: 'storekeeper', mustChangePassword: true })
    const { accessToken } = (await loginRequest('store1', TEST_PASSWORD)).json() as {
      accessToken: string
    }

    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: authHeader(accessToken),
      payload: { currentPassword: TEST_PASSWORD, newPassword: 'a-brand-new-password' },
    })

    const reused = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: authHeader(accessToken),
    })
    assert.equal(reused.statusCode, 401)
  })

  test('a wrong current password is 401', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    const { accessToken } = await loginAs(app, 'store1')

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: authHeader(accessToken),
      payload: { currentPassword: 'not-the-password', newPassword: 'a-brand-new-password' },
    })

    assert.equal(response.statusCode, 401)
  })

  test('a weak new password is 422 WEAK_PASSWORD', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    const { accessToken } = await loginAs(app, 'store1')

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: authHeader(accessToken),
      payload: { currentPassword: TEST_PASSWORD, newPassword: 'password' },
    })

    assert.equal(response.statusCode, 422)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'WEAK_PASSWORD')
  })

  test('reusing the current password as the new one is refused', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    const { accessToken } = await loginAs(app, 'store1')

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: authHeader(accessToken),
      payload: { currentPassword: TEST_PASSWORD, newPassword: TEST_PASSWORD },
    })

    assert.equal(response.statusCode, 422)
  })
})

describe('refresh rotation (plan table 32)', () => {
  test('a refresh returns a new access token and a new cookie', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    const session = await loginAs(app, 'store1')

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { shaheen_refresh: session.refreshCookie! },
    })

    assert.equal(response.statusCode, 200)
    const body = response.json() as { accessToken: string }
    assert.equal(typeof body.accessToken, 'string')

    const setCookie = response.headers['set-cookie']
    const cookie = Array.isArray(setCookie) ? setCookie[0]! : String(setCookie)
    assert.notEqual(cookie.match(/shaheen_refresh=([^;]+)/)?.[1], session.refreshCookie)
  })

  test('presenting an already-rotated token revokes the family', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    const session = await loginAs(app, 'store1')

    // First rotation: the old token is now marked replaced.
    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { shaheen_refresh: session.refreshCookie! },
    })
    const rotatedCookie =
      (Array.isArray(first.headers['set-cookie']) ? first.headers['set-cookie'][0]! : String(first.headers['set-cookie']))
        .match(/shaheen_refresh=([^;]+)/)?.[1] ?? ''

    // The old one comes back: that is a replay, so the whole family dies.
    const replay = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { shaheen_refresh: session.refreshCookie! },
    })
    assert.equal(replay.statusCode, 401)
    assert.equal((replay.json() as { error: { code: string } }).error.code, 'TOKEN_REUSE')

    // And the token that was legitimately issued is dead too.
    const afterReuse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { shaheen_refresh: rotatedCookie },
    })
    assert.equal(afterReuse.statusCode, 401)
  })

  test('refresh without a cookie is 401', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh' })
    assert.equal(response.statusCode, 401)
  })

  test('a refresh token from a deactivated account stops working', async () => {
    const user = await createUser({ username: 'store1', role: 'storekeeper' })
    const session = await loginAs(app, 'store1')

    await appSql('UPDATE users SET is_active = false, deactivated_at = now() WHERE id = $1', [user.id])

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { shaheen_refresh: session.refreshCookie! },
    })
    assert.equal(response.statusCode, 401)
  })
})

describe('logout', () => {
  test('logout revokes the session and clears the cookie', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    const session = await loginAs(app, 'store1')

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: authHeader(session.accessToken),
      cookies: { shaheen_refresh: session.refreshCookie! },
    })
    assert.equal(response.statusCode, 204)

    const afterLogout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { shaheen_refresh: session.refreshCookie! },
    })
    assert.equal(afterLogout.statusCode, 401)
  })

  test('logout ends the access token too, not only the refresh token', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    const session = await loginAs(app, 'store1')

    const before = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: authHeader(session.accessToken),
    })
    assert.equal(before.statusCode, 200)

    const loggedOut = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: authHeader(session.accessToken),
      cookies: { shaheen_refresh: session.refreshCookie! },
    })
    assert.equal(loggedOut.statusCode, 204)

    // The token has not expired: the epoch bump is what ends it.
    const after = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: authHeader(session.accessToken),
    })
    assert.equal(after.statusCode, 401)
  })

  test('logout-all ends every session of that user', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    const phone = await loginAs(app, 'store1')
    const desk = await loginAs(app, 'store1')

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout-all',
      headers: authHeader(phone.accessToken),
    })
    assert.equal(response.statusCode, 204)

    for (const session of [phone, desk]) {
      const refresh = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        cookies: { shaheen_refresh: session.refreshCookie! },
      })
      assert.equal(refresh.statusCode, 401)

      const stillLive = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: authHeader(session.accessToken),
      })
      assert.equal(stillLive.statusCode, 401)
    }
  })
})

describe('a live token after the account changed', () => {
  test('deactivating a user kills their access token on the next request', async () => {
    const user = await createUser({ username: 'store1', role: 'storekeeper' })
    const session = await loginAs(app, 'store1')

    await appSql('UPDATE users SET is_active = false, deactivated_at = now() WHERE id = $1', [user.id])

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: authHeader(session.accessToken),
    })
    assert.equal(response.statusCode, 401)
  })

  test('a stale epoch is refused even while the user is active', async () => {
    const user = await createUser({ username: 'store1', role: 'storekeeper' })
    const session = await loginAs(app, 'store1')

    // This is what a password change or a forced logout does.
    await appSql('UPDATE users SET token_epoch = token_epoch + 1 WHERE id = $1', [user.id])

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: authHeader(session.accessToken),
    })
    assert.equal(response.statusCode, 401)
  })
})

describe('GET /auth/me', () => {
  test('returns the role, the assigned chambers and the capabilities', async () => {
    const chamber = await createWarehouse({ code: 'CH01' })
    await createUser({
      username: 'store1',
      role: 'storekeeper',
      warehouseIds: [chamber.id],
    })

    const session = await loginAs(app, 'store1')
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: authHeader(session.accessToken),
    })

    assert.equal(response.statusCode, 200)

    const body = response.json() as {
      role: string
      warehouses: Array<{ code: string }>
      capabilities: string[]
      user: { username: string }
    }

    assert.equal(body.role, 'storekeeper')
    assert.deepEqual(
      body.warehouses.map((warehouse) => warehouse.code),
      ['CH01'],
    )
    assert.ok(body.capabilities.includes('submission.create'))
    assert.ok(!body.capabilities.includes('users.manage'))
    assert.equal(body.user.username, 'store1')
  })

  test('never includes the password hash', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    const session = await loginAs(app, 'store1')

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: authHeader(session.accessToken),
    })

    assert.doesNotMatch(response.body, /password_hash|argon2/)
  })
})

// A limit is read once, when the app registers its routes, so a test that wants
// to watch one trip builds its own app with a small number rather than lowering
// the limit for the whole suite.
type LimitName = 'LOGIN_RATE_LIMIT_MAX' | 'REFRESH_RATE_LIMIT_MAX' | 'CHANGE_PASSWORD_RATE_LIMIT_MAX'

async function withLimits(
  overrides: Partial<Record<LimitName, number>>,
  run: (limited: FastifyInstance) => Promise<void>,
): Promise<void> {
  const previous: Partial<Record<LimitName, number>> = {}
  for (const name of Object.keys(overrides) as LimitName[]) {
    previous[name] = env[name]
    env[name] = overrides[name]!
  }
  const { app: limited } = await buildTestApp()
  try {
    await run(limited)
  } finally {
    await limited.close()
    for (const name of Object.keys(previous) as LimitName[]) {
      env[name] = previous[name]!
    }
  }
}

describe('the limits on the routes off the login page', () => {
  test('a locked account answers 423, and the limiter does not speak over it', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })

    await withLimits({ LOGIN_RATE_LIMIT_MAX: 5 }, async (limited) => {
      for (let attempt = 1; attempt <= 4; attempt += 1) {
        const refused = await limited.inject({
          method: 'POST',
          url: '/api/v1/auth/login',
          payload: { username: 'store1', password: 'wrong-password-x' },
        })
        assert.equal(refused.statusCode, 401, `attempt ${attempt} is a refusal, not a block`)
      }

      // The fifth failure locks the account. From here the lock is the answer,
      // even though the limiter's own count has reached its maximum.
      const fifth = await limited.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { username: 'store1', password: 'wrong-password-x' },
      })
      assert.equal(fifth.statusCode, 423)
      assert.equal(fifth.json().error.code, 'ACCOUNT_LOCKED')

      for (const password of ['wrong-password-x', TEST_PASSWORD]) {
        const locked = await limited.inject({
          method: 'POST',
          url: '/api/v1/auth/login',
          payload: { username: 'store1', password },
        })
        assert.equal(locked.statusCode, 423, 'the lock answers, not the limiter')
        assert.equal(locked.json().error.code, 'ACCOUNT_LOCKED')
      }
    })
  })

  test('the limiter answers 429 for a username with no account to lock', async () => {
    await withLimits({ LOGIN_RATE_LIMIT_MAX: 5 }, async (limited) => {
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        const refused = await limited.inject({
          method: 'POST',
          url: '/api/v1/auth/login',
          payload: { username: 'nobody-here', password: 'wrong-password-x' },
        })
        assert.equal(refused.statusCode, 401, `attempt ${attempt} is a refusal, not a block`)
      }

      const blocked = await limited.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { username: 'nobody-here', password: 'wrong-password-x' },
      })
      assert.equal(blocked.statusCode, 429)
      assert.equal(blocked.json().error.code, 'RATE_LIMITED')
    })
  })

  test('refresh answers 429 once the limit is passed, not 500', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    const session = await loginAs(app, 'store1')

    await withLimits({ REFRESH_RATE_LIMIT_MAX: 3 }, async (limited) => {
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        const guess = await limited.inject({
          method: 'POST',
          url: '/api/v1/auth/refresh',
          cookies: { shaheen_refresh: 'A'.repeat(43) },
        })
        assert.equal(guess.statusCode, 401, 'a token this database never issued is refused')
      }

      const blocked = await limited.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        cookies: { shaheen_refresh: session.refreshCookie! },
      })
      assert.equal(blocked.statusCode, 429)
      assert.equal(blocked.json().error.code, 'RATE_LIMITED')
    })
  })

  test('change-password answers 429 once the limit is passed, not 500', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    const session = await loginAs(app, 'store1')

    await withLimits({ CHANGE_PASSWORD_RATE_LIMIT_MAX: 3 }, async (limited) => {
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        const guess = await limited.inject({
          method: 'POST',
          url: '/api/v1/auth/change-password',
          headers: authHeader(session.accessToken),
          payload: { currentPassword: 'wrong-password-here', newPassword: 'another-wrong-one-1' },
        })
        assert.notEqual(guess.statusCode, 429, 'a wrong current password is a refusal, not a block')
      }

      const blocked = await limited.inject({
        method: 'POST',
        url: '/api/v1/auth/change-password',
        headers: authHeader(session.accessToken),
        payload: { currentPassword: TEST_PASSWORD, newPassword: 'another-wrong-one-1' },
      })
      assert.equal(blocked.statusCode, 429)
      assert.equal(blocked.json().error.code, 'RATE_LIMITED')
    })
  })
})

describe('sessions and devices: the account sees where it is signed in', () => {
  async function loginWithAgent(username: string, agent: string) {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username, password: TEST_PASSWORD },
      headers: { 'user-agent': agent },
    })
    assert.equal(response.statusCode, 200)
    const cookie = response.cookies.find((entry) => entry.name === 'shaheen_refresh')
    assert.ok(cookie, 'the login sets the refresh cookie')
    return {
      token: (response.json() as { accessToken: string }).accessToken,
      refresh: cookie!.value,
    }
  }

  type Session = { id: string; current: boolean; userAgent: string | null; createdAt: string; lastUsedAt: string }

  async function sessionsOf(token: string): Promise<Session[]> {
    const response = await app.inject({ method: 'GET', url: '/api/v1/auth/sessions', headers: authHeader(token) })
    assert.equal(response.statusCode, 200)
    return (response.json() as { sessions: Session[] }).sessions
  }

  test('a second sign-in is a second session, labelled with the agent the client sent', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    await loginWithAgent('store1', 'Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537.36')
    const phone = await loginWithAgent('store1', 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile')

    const sessions = await sessionsOf(phone.token)
    assert.equal(sessions.length, 2)
    // Exactly one of them is the request that asked, so the screen can say "this one".
    assert.equal(sessions.filter((session) => session.current).length, 1)
    assert.equal(sessions.find((session) => session.current)!.id !== undefined, true)
    const labels = sessions.map((session) => session.userAgent ?? '')
    assert.ok(labels.some((label) => label.includes('Android')), 'the phone is labelled from its own header')
    assert.ok(labels.some((label) => label.includes('Windows')), 'the desktop is labelled too')
  })

  test('ending one session stops it refreshing and leaves the other one working', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    const desktop = await loginWithAgent('store1', 'Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537.36')
    const phone = await loginWithAgent('store1', 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile')

    const sessions = await sessionsOf(phone.token)
    const other = sessions.find((session) => !session.current)!

    const revoked = await app.inject({
      method: 'POST',
      url: `/api/v1/auth/sessions/${other.id}/revoke`,
      headers: authHeader(phone.token),
    })
    assert.equal(revoked.statusCode, 200)
    assert.deepEqual(revoked.json(), { revoked: true, current: false })

    // The ended session cannot refresh, which is what "ended" means for good.
    const dead = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { shaheen_refresh: desktop.refresh },
    })
    assert.equal(dead.statusCode, 401)

    // The one that was not ended still refreshes.
    const alive = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { shaheen_refresh: phone.refresh },
    })
    assert.equal(alive.statusCode, 200)

    const left = await sessionsOf(phone.token)
    assert.equal(left.length, 1)
    assert.equal(left[0]!.current, true)

    // And the end of a session is in the audit log, not only in the table.
    const rows = await appSql<{ count: number }>(
      "SELECT count(*)::int AS count FROM audit_log WHERE action = 'auth.session_revoked'",
    )
    assert.equal(rows[0]!.count, 1)
  })

  test("another account's session is not found, not forbidden", async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    await createUser({ username: 'store2', role: 'storekeeper' })
    const mine = await loginWithAgent('store1', 'Mozilla/5.0 (Windows NT 10.0) Chrome/120')
    const theirs = await loginWithAgent('store2', 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile')
    const theirSession = (await sessionsOf(theirs.token))[0]!

    const attempt = await app.inject({
      method: 'POST',
      url: `/api/v1/auth/sessions/${theirSession.id}/revoke`,
      headers: authHeader(mine.token),
    })
    assert.equal(attempt.statusCode, 404)
    assert.equal(attempt.json().error.code, 'NOT_FOUND')

    // Their session is untouched, and the list only ever shows your own.
    assert.equal((await sessionsOf(theirs.token)).length, 1)
    assert.equal((await sessionsOf(mine.token)).length, 1)
  })

  test('ending the session you are on ends it, and says so', async () => {
    await createUser({ username: 'store1', role: 'storekeeper' })
    const phone = await loginWithAgent('store1', 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile')
    const current = (await sessionsOf(phone.token)).find((session) => session.current)!

    const revoked = await app.inject({
      method: 'POST',
      url: `/api/v1/auth/sessions/${current.id}/revoke`,
      headers: authHeader(phone.token),
    })
    assert.equal(revoked.statusCode, 200)
    assert.equal((revoked.json() as { current: boolean }).current, true)
    assert.equal((await sessionsOf(phone.token)).length, 0)
  })
})
