/**
 * Health and the two envelope edges (plan sections 7.21 and 3.8).
 */
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp } from '../helpers/app.js'
import { closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance

before(async () => {
  await ensureSchema()
  await resetDatabase()
  ;({ app } = await buildTestApp())
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('GET /health', () => {
  test('answers without a token, because a monitor has none', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' })

    assert.equal(response.statusCode, 200)

    const body = response.json() as {
      status: string
      version: string
      db: string
      backupAgeHours: number | null
      pdfWorker: string
      fontCheck: string
      versions: { node: string; postgres: string | null }
    }

    assert.equal(body.status, 'ok')
    assert.equal(body.db, 'up')
    assert.match(body.version, /^\d+\.\d+\.\d+$/)
    assert.equal(body.versions.node, process.version)
    assert.match(body.versions.postgres ?? '', /^PostgreSQL \d+/)

    // Honest about what does not exist yet, rather than a green tick.
    assert.equal(body.backupAgeHours, null)
    assert.equal(body.pdfWorker, 'not_configured')
    assert.equal(body.fontCheck, 'not_configured')
  })

  test('carries no secrets', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' })
    const body = response.body.toLowerCase()

    for (const forbidden of ['password', 'secret', 'database_url', 'jwt', 'token']) {
      assert.ok(!body.includes(forbidden), `health body should not mention ${forbidden}`)
    }
  })
})

describe('the error envelope', () => {
  test('an unknown route is a 404 in the same shape', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/does-not-exist' })

    assert.equal(response.statusCode, 404)
    const body = response.json() as { error: { code: string; requestId: string } }
    assert.equal(body.error.code, 'NOT_FOUND')
    assert.match(body.error.requestId, /^req_/)
  })

  test('malformed JSON is a 400 BAD_REQUEST', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { 'content-type': 'application/json' },
      payload: '{"username": ',
    })

    assert.equal(response.statusCode, 400)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'BAD_REQUEST')
  })

  test('a validation failure names every bad field', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: '', password: '' },
    })

    assert.equal(response.statusCode, 422)
    const body = response.json() as {
      error: { code: string; details: { fields: Array<{ path: string }> } }
    }
    assert.equal(body.error.code, 'VALIDATION_FAILED')
    assert.ok(body.error.details.fields.length >= 2)
  })

  test('the request id is echoed on the response', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { 'x-request-id': 'req_from_the_phone' },
    })

    assert.equal(response.headers['x-request-id'], 'req_from_the_phone')
  })
})
