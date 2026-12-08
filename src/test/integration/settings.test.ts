/**
 * Settings (plan sections 7.21 and 7.13, appendix A).
 *
 * The most useful test here is the one that compares the database rows with the
 * catalogue in code: those are the same 21 defaults written down twice, once in
 * SQL and once in TypeScript, and this is what stops them drifting.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createUser } from '../helpers/factories.js'
import { SETTINGS_CATALOGUE } from '../../lib/settings-catalogue.js'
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

describe('the settings catalogue and the database agree', () => {
  test('every catalogued key has a row, with the catalogued default', async () => {
    const rows = await appSql<{ key: string; value: unknown }>('SELECT key, value_json AS value FROM settings')
    const byKey = new Map(rows.map((row) => [row.key, row.value]))

    assert.equal(rows.length, SETTINGS_CATALOGUE.length)

    for (const definition of SETTINGS_CATALOGUE) {
      assert.ok(byKey.has(definition.key), `missing setting row: ${definition.key}`)
      assert.deepEqual(byKey.get(definition.key), definition.default, `wrong default for ${definition.key}`)
    }
  })
})

describe('GET /settings', () => {
  test('returns every setting with its type, bounds and description', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/settings',
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    const body = response.json() as {
      data: Array<{ key: string; value: unknown; type: string; min: number | null; locked: boolean }>
    }

    assert.equal(body.data.length, SETTINGS_CATALOGUE.length)

    const threshold = body.data.find((row) => row.key === 'approval.cartonThreshold')
    assert.equal(threshold?.value, 25)
    assert.equal(threshold?.type, 'integer')
    assert.equal(threshold?.min, 0)

    const locked = body.data.find((row) => row.key === 'stock.allowNegativeOverride')
    assert.equal(locked?.locked, true)
  })
})

describe('PATCH /settings', () => {
  test('changes a value and audits the before and after', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/v1/settings',
      headers: authHeader(adminToken),
      payload: { key: 'approval.cartonThreshold', value: 40 },
    })

    assert.equal(response.statusCode, 200)
    assert.equal((response.json() as { value: number }).value, 40)

    const rows = await appSql<{ before_json: { value: number }; after_json: { value: number } }>(
      "SELECT before_json, after_json FROM audit_log WHERE action = 'settings.updated'",
    )
    assert.equal(rows[0]!.before_json.value, 25)
    assert.equal(rows[0]!.after_json.value, 40)
  })

  test('a value outside the bounds is a 422', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/v1/settings',
      headers: authHeader(adminToken),
      payload: { key: 'approval.cartonThreshold', value: 999999 },
    })

    assert.equal(response.statusCode, 422)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'VALIDATION_FAILED')
  })

  test('a value of the wrong type is a 422', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/v1/settings',
      headers: authHeader(adminToken),
      payload: { key: 'approval.cartonThreshold', value: 'forty' },
    })

    assert.equal(response.statusCode, 422)
  })

  test('an unknown key is a 422 naming the key field', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/v1/settings',
      headers: authHeader(adminToken),
      payload: { key: 'approval.nonsense', value: 1 },
    })

    assert.equal(response.statusCode, 422)
    const body = response.json() as { error: { details: { fields: Array<{ path: string }> } } }
    assert.equal(body.error.details.fields[0]!.path, 'key')
  })

  test('a locked setting cannot be changed, even to its own value', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/v1/settings',
      headers: authHeader(adminToken),
      payload: { key: 'stock.allowNegativeOverride', value: true },
    })

    assert.equal(response.statusCode, 422)
    assert.match((response.json() as { error: { message: string } }).error.message, /invalid|locked/i)
  })

  test('an enum setting only accepts its listed values', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/v1/settings',
      headers: authHeader(adminToken),
      payload: { key: 'ui.defaultLocale', value: 'fr' },
    })

    assert.equal(response.statusCode, 422)
  })
})

describe('/settings/approval-rules (plan section 7.13)', () => {
  test('reads the five rules with their defaults', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/settings/approval-rules',
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.json(), {
      cartonThreshold: 25,
      requireOverrideApproval: true,
      requireAdjustmentApproval: true,
      countVarianceTolerance: 2,
      requireScanForOutflow: true,
    })
  })

  test('writes all five in one transaction, with one audit row', async () => {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/v1/settings/approval-rules',
      headers: authHeader(adminToken),
      payload: {
        cartonThreshold: 30,
        requireOverrideApproval: false,
        requireAdjustmentApproval: true,
        countVarianceTolerance: 5,
        requireScanForOutflow: false,
      },
    })

    assert.equal(response.statusCode, 200)

    const readBack = await app.inject({
      method: 'GET',
      url: '/api/v1/settings/approval-rules',
      headers: authHeader(adminToken),
    })
    assert.equal((readBack.json() as { cartonThreshold: number }).cartonThreshold, 30)

    const rows = await appSql<{ count: number }>(
      "SELECT count(*)::int AS count FROM audit_log WHERE action = 'settings.approval_rules_updated'",
    )
    assert.equal(rows[0]!.count, 1)
  })

  test('one out-of-range value refuses the whole form, writing nothing', async () => {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/v1/settings/approval-rules',
      headers: authHeader(adminToken),
      payload: {
        cartonThreshold: 30,
        requireOverrideApproval: false,
        requireAdjustmentApproval: true,
        countVarianceTolerance: -5,
        requireScanForOutflow: false,
      },
    })

    assert.equal(response.statusCode, 422)

    // Nothing was written: the threshold is still the default.
    const rows = await appSql<{ value: unknown }>(
      "SELECT value_json AS value FROM settings WHERE key = 'approval.cartonThreshold'",
    )
    assert.equal(rows[0]!.value, 25)
  })
})
