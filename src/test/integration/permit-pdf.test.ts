/**
 * The printable permit (plan sections 5.6 and 8.4).
 *
 * These tests print a real PDF with the machine's Chrome, which is the point:
 * a mock would prove nothing about Arabic shaping or about Chrome being present.
 * The movement here is an inflow, because an outflow needs a permit row from the
 * counter and the rendering path is identical for both.
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'
import { absolutePath } from '../../lib/uploads.js'

let app: FastifyInstance
let adminToken: string
let adminId: string
let batchId: string

async function inflowMovement(): Promise<string> {
  const id = randomUUID()
  await appSql(
    `INSERT INTO movements (id, batch_id, type, qty, qty_delta, movement_date, receiver_name, storekeeper_user_id)
     VALUES ($1, $2, 'inflow', 40, 40, $3, 'أحمد', $4)`,
    [id, batchId, new Date().toISOString().slice(0, 10), adminId],
  )
  return id
}

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  const admin = await createUser({ username: 'admin1', role: 'admin' })
  adminId = admin.id
  adminToken = (await loginAs(app, 'admin1')).accessToken
  const warehouseId = (await createWarehouse({ code: 'CH01' })).id
  const category = await createCategory()
  const item = await createItem({ code: 'PDF-01', categoryId: category.id, effectiveFrom: '2025-01-01' })
  batchId = (await seedBatch({ warehouseId, itemId: item.id, productionDate: '2026-11-01', qty: 500, actorUserId: adminId })).id
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('the permit PDF', () => {
  test('renders a PDF, stores it, and records a finished job', async () => {
    const movementId = await inflowMovement()
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/movements/${movementId}/permit.pdf`,
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 201, response.body.slice(0, 300))
    assert.match(String(response.headers['content-type']), /application\/pdf/)
    const body = response.rawPayload
    assert.equal(body.subarray(0, 4).toString(), '%PDF')
    assert.ok(body.length > 1000, `a real PDF, not an empty page (${body.length} bytes)`)

    const jobs = await appSql<{ status: string; relativePath: string | null }>(
      `SELECT status, relative_path AS "relativePath" FROM pdf_jobs WHERE ref_id = $1`,
      [movementId],
    )
    assert.equal(jobs.length, 1)
    assert.equal(jobs[0]!.status, 'done')
    assert.ok(jobs[0]!.relativePath)
    assert.ok(existsSync(absolutePath(jobs[0]!.relativePath!)), 'the PDF is on disk')
  })

  test('GET returns the last rendered permit', async () => {
    const movementId = await inflowMovement()
    const generated = await app.inject({
      method: 'POST',
      url: `/api/v1/movements/${movementId}/permit.pdf`,
      headers: authHeader(adminToken),
    })
    const fetched = await app.inject({
      method: 'GET',
      url: `/api/v1/movements/${movementId}/permit.pdf`,
      headers: authHeader(adminToken),
    })
    assert.equal(fetched.statusCode, 200, fetched.body.slice(0, 200))
    assert.equal(fetched.rawPayload.length, generated.rawPayload.length)
  })

  test('GET before anything was rendered is a 404', async () => {
    const movementId = await inflowMovement()
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/movements/${movementId}/permit.pdf`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 404, response.body)
  })
})
