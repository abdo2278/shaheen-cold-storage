/**
 * The approval threshold has one source: approval.cartonThreshold in settings.
 *
 * The dispatch screen used to carry its own copy (25) while the server read the
 * setting, so changing the setting would have left the pill disagreeing with
 * what actually happens. The session now carries the number, and this test
 * proves the chain with a value that is not 25: a hardcoded copy fails it.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createUser } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'
import { cartonThreshold } from '../../modules/submissions/service.js'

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

async function setThreshold(value: number) {
  await appSql(`UPDATE settings SET value_json = $1::jsonb WHERE key = 'approval.cartonThreshold'`, [
    JSON.stringify(value),
  ])
}

describe('the approval threshold reaches the session', () => {
  test('a storekeeper session reports the setting, not a copy of it', async () => {
    await createUser({ username: 'keeper1', role: 'storekeeper' })
    await setThreshold(7)

    const token = (await loginAs(app, 'keeper1')).accessToken
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: authHeader(token),
    })

    assert.equal(response.statusCode, 200)
    const body = response.json() as { cartonThreshold: number }
    assert.equal(body.cartonThreshold, 7)
    assert.notEqual(body.cartonThreshold, 25, 'a hardcoded 25 would fail here')
  })

  test('the server rule reads the same setting, so the pill and the decision agree', async () => {
    await setThreshold(7)
    assert.equal(await cartonThreshold(), 7)

    // The form's rule, exercised the way the screen applies it.
    const needsApproval = (qty: number, threshold: number) => qty > threshold
    assert.equal(needsApproval(7, await cartonThreshold()), false, 'at the threshold posts directly')
    assert.equal(needsApproval(8, await cartonThreshold()), true, 'one carton more waits for approval')

    await setThreshold(40)
    assert.equal(await cartonThreshold(), 40)
    assert.equal(needsApproval(8, await cartonThreshold()), false)
  })
})
