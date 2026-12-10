/**
 * Changing your own password, and the idle lock's password check.
 *
 * The old password is checked on the server. After a change every other session
 * of the user is dead and the one that changed it stays signed in.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs, TEST_PASSWORD } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createUser } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
const NEW_PASSWORD = 'a-brand-new-password-77'

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})
beforeEach(async () => {
  await resetDatabase()
  await createUser({ username: 'keeper1', role: 'storekeeper' })
})
after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

const change = (token: string, currentPassword: string, newPassword: string) =>
  app.inject({
    method: 'POST',
    url: '/api/v1/auth/change-password',
    headers: authHeader(token),
    payload: { currentPassword, newPassword },
  })
const me = (token: string) =>
  app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: authHeader(token) })

describe('changing your own password', () => {
  test('a wrong old password is refused by the server and nothing changes', async () => {
    const session = await loginAs(app, 'keeper1')
    const res = await change(session.accessToken, 'not-my-password', NEW_PASSWORD)
    assert.equal(res.statusCode, 401)
    assert.equal((await me(session.accessToken)).statusCode, 200)
    const again = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'keeper1', password: TEST_PASSWORD },
    })
    assert.equal(again.statusCode, 200)
  })

  test('the other sessions die and this one stays signed in', async () => {
    const phone = await loginAs(app, 'keeper1')
    const desk = await loginAs(app, 'keeper1')

    const res = await change(desk.accessToken, TEST_PASSWORD, NEW_PASSWORD)
    assert.equal(res.statusCode, 200, res.body)
    const fresh = (res.json() as { accessToken: string }).accessToken
    const cookie = res.cookies.find((entry) => entry.name === 'shaheen_refresh')
    assert.ok(cookie !== undefined && cookie.value !== '', 'a new refresh cookie came with it')

    // This session: the new token works, and so does its refresh cookie.
    assert.equal((await me(fresh)).statusCode, 200)
    const refreshed = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { shaheen_refresh: cookie!.value },
    })
    assert.equal(refreshed.statusCode, 200)

    // The other session: its access token and its refresh cookie are both dead.
    assert.equal((await me(phone.accessToken)).statusCode, 401)
    const dead = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { shaheen_refresh: phone.refreshCookie! },
    })
    assert.equal(dead.statusCode, 401)
    // The caller's own old token is also replaced, not kept alive.
    assert.equal((await me(desk.accessToken)).statusCode, 401)

    // The old password no longer signs in; the new one does.
    const old = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'keeper1', password: TEST_PASSWORD },
    })
    assert.equal(old.statusCode, 401)
    const next = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'keeper1', password: NEW_PASSWORD },
    })
    assert.equal(next.statusCode, 200)

    const rows = await appSql<{ after_json: { otherSessionsEnded?: boolean } }>(
      `SELECT after_json FROM audit_log WHERE action = 'auth.password_changed'`,
    )
    assert.equal(rows.length, 1)
    assert.equal(rows[0]!.after_json.otherSessionsEnded, true)
  })

  test('the password rules are unchanged: weak and same-as-current are still refused', async () => {
    const session = await loginAs(app, 'keeper1')
    assert.equal((await change(session.accessToken, TEST_PASSWORD, 'password')).statusCode, 422)
    assert.equal((await change(session.accessToken, TEST_PASSWORD, TEST_PASSWORD)).statusCode, 422)
  })
})

describe('the idle lock', () => {
  test('/auth/unlock accepts the right password and refuses a wrong one, creating no session', async () => {
    const session = await loginAs(app, 'keeper1')
    const before = await appSql<{ n: string }>(`SELECT count(*)::text AS n FROM refresh_tokens`)
    const ok = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/unlock',
      headers: authHeader(session.accessToken),
      payload: { password: TEST_PASSWORD },
    })
    assert.equal(ok.statusCode, 204)
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/unlock',
      headers: authHeader(session.accessToken),
      payload: { password: 'nope' },
    })
    assert.equal(bad.statusCode, 401)
    const after = await appSql<{ n: string }>(`SELECT count(*)::text AS n FROM refresh_tokens`)
    assert.equal(after[0]!.n, before[0]!.n)
    const anon = await app.inject({ method: 'POST', url: '/api/v1/auth/unlock', payload: { password: TEST_PASSWORD } })
    assert.equal(anon.statusCode, 401)
  })

  test('the period is a setting: /me carries it, the admin can change it, 0 means never', async () => {
    await createUser({ username: 'admin1', role: 'admin' })
    const admin = await loginAs(app, 'admin1')
    const first = (await me(admin.accessToken)).json() as { idleLockMinutes: number }
    assert.equal(first.idleLockMinutes, 30)

    const patch = await app.inject({
      method: 'PATCH',
      url: '/api/v1/settings',
      headers: authHeader(admin.accessToken),
      payload: { key: 'session.idleLockMinutes', value: 10 },
    })
    assert.equal(patch.statusCode, 200, patch.body)
    assert.equal(((await me(admin.accessToken)).json() as { idleLockMinutes: number }).idleLockMinutes, 10)

    const off = await app.inject({
      method: 'PATCH',
      url: '/api/v1/settings',
      headers: authHeader(admin.accessToken),
      payload: { key: 'session.idleLockMinutes', value: 0 },
    })
    assert.equal(off.statusCode, 200)
    const tooBig = await app.inject({
      method: 'PATCH',
      url: '/api/v1/settings',
      headers: authHeader(admin.accessToken),
      payload: { key: 'session.idleLockMinutes', value: 481 },
    })
    assert.equal(tooBig.statusCode, 422)
  })
})
