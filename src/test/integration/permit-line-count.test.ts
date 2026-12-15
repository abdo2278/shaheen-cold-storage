/**
 * A permit's figures count each line once (owner, 2026-12-14).
 *
 * The permit query builds a permit's contents from two places: its lines, and
 * the ledger for a permit whose lines were never written (the submission path
 * posts a movement against a bare permit). The two were added together, so a
 * permit that had both — every permit an admin has undone, because the reversal
 * movement points at the same permit — read as twice as many lines with twice
 * the quantity. That number is the المطلوب figure on the approvals screen.
 *
 * These tests pin both shapes: a permit posted the old way reads as one line
 * with its own quantity, and a permit that was reversed still reads as the two
 * lines it has.
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string
let adminId: string
let keeperToken: string
let warehouseId: string
let itemId: string

const TODAY = new Date().toISOString().slice(0, 10)

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  const admin = await createUser({ username: 'admin1', role: 'admin' })
  adminId = admin.id
  adminToken = (await loginAs(app, 'admin1')).accessToken
  warehouseId = (await createWarehouse({ code: 'CH01' })).id
  await createUser({ username: 'keeper1', role: 'storekeeper', warehouseIds: [warehouseId] })
  keeperToken = (await loginAs(app, 'keeper1')).accessToken

  const category = await createCategory()
  itemId = (await createItem({ code: 'CNT-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id
  await appSql(`UPDATE settings SET value_json = '1000'::jsonb WHERE key = 'approval.cartonThreshold'`)
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

let batchDay = 10

/** A batch with stock on hand, written the way the service writes it. */
async function stocked(qty: number): Promise<string> {
  batchDay += 1
  const batch = await seedBatch({
    warehouseId,
    itemId,
    productionDate: `2026-01-${String(batchDay).padStart(2, '0')}`,
    months: 12,
    actorUserId: adminId,
  })
  const loaded = await app.inject({
    method: 'POST',
    url: '/api/v1/movements/inflow',
    headers: authHeader(adminToken),
    payload: { batchId: batch.id, qty, movementDate: TODAY },
  })
  assert.equal(loaded.statusCode, 201, loaded.body)
  return batch.id
}

type PermitRead = {
  permit: { id: string; permitNo: string; lineCount: number; qtyTotal: string; reversedLines: number }
  lines: Array<{ id: string; qty: string }>
}

async function read(permitId: string): Promise<PermitRead> {
  const response = await app.inject({
    method: 'GET',
    url: `/api/v1/permits/${permitId}`,
    headers: authHeader(adminToken),
  })
  assert.equal(response.statusCode, 200, response.body)
  return response.json() as PermitRead
}

async function draft(permitNo: string): Promise<string> {
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/permits',
    headers: authHeader(keeperToken),
    payload: { permitNo, permitDate: TODAY, direction: 'outflow' },
  })
  assert.equal(created.statusCode, 201, created.body)
  return (created.json() as { permit: { id: string } }).permit.id
}

describe("a permit's lines are counted once", () => {
  test('a permit posted the old way reads as one line with its own quantity', async () => {
    const batchId = await stocked(100)

    // The phone path: one movement against a bare permit, no permit_lines at all.
    const dispatched = await app.inject({
      method: 'POST',
      url: '/api/v1/submissions',
      headers: { ...authHeader(keeperToken), 'x-device-id': 'phone-1' },
      payload: {
        clientUuid: randomUUID(),
        batchId,
        qty: 5,
        movementDate: TODAY,
        permitNo: 'OLD-1',
        recordedAtDevice: new Date().toISOString(),
        deviceId: 'phone-1',
      },
    })
    assert.equal(dispatched.statusCode, 201, dispatched.body)
    assert.equal((dispatched.json() as { decision: string }).decision, 'approved')

    const permits = await appSql<{ id: string }>(
      `SELECT id FROM permits WHERE permit_no = 'OLD-1' ORDER BY created_at DESC LIMIT 1`,
    )
    const permitId = permits[0]!.id
    const lines = await appSql<{ n: string }>(
      `SELECT count(*)::text AS n FROM permit_lines WHERE permit_id = $1`,
      [permitId],
    )
    assert.equal(lines[0]!.n, '0', 'the old path writes no lines, so the ledger is the only source')

    const permit = await read(permitId)
    assert.equal(permit.permit.lineCount, 1)
    assert.equal(Number(permit.permit.qtyTotal), 5)
    assert.equal(permit.lines.length, 0)
  })

  test('a permit that was undone still reads as the lines it has, not double', async () => {
    const first = await stocked(40)
    const second = await stocked(40)
    const permitId = await draft('REV-1')

    for (const line of [
      { batchId: first, qty: 10 },
      { batchId: second, qty: 15 },
    ]) {
      const added = await app.inject({
        method: 'POST',
        url: `/api/v1/permits/${permitId}/lines`,
        headers: authHeader(keeperToken),
        payload: { ...line, direction: 'outflow' },
      })
      assert.equal(added.statusCode, 201, added.body)
    }

    const submitted = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/submit`,
      headers: authHeader(keeperToken),
    })
    assert.equal(submitted.statusCode, 200, submitted.body)

    const before = await read(permitId)
    assert.equal(before.permit.lineCount, 2)
    assert.equal(Number(before.permit.qtyTotal), 25)

    const reversed = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${permitId}/reverse`,
      headers: authHeader(adminToken),
      payload: { reason: 'الإذن اتعمل برقم غلط' },
    })
    assert.equal(reversed.statusCode, 200, reversed.body)

    const after = await read(permitId)
    // The reversal movements point at the same permit. They are not lines.
    assert.equal(after.permit.lineCount, 2)
    assert.equal(Number(after.permit.qtyTotal), 25)
    assert.equal(after.permit.reversedLines, 2)
    assert.equal(after.lines.length, 2)
  })
})
